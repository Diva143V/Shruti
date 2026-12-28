import { RESEARCH_UPLOAD_SECTION, UPLOAD_SECTION_NAME_LIMIT } from "@book-tale/shared";
import { Router } from "express";
import multer from "multer";
import { z } from "zod";
import { books, getBookById } from "../books.js";
import { getSacredOverview } from "../catalog/sacredSyllabus.js";
import type { AppConfig } from "../config.js";
import {
  chunkDocumentPages,
  DocumentParseError,
  fetchAndParseWebArticle,
  parseDocument,
} from "../ingestion/index.js";
import type { RateLimiter } from "../middleware/rateLimit.js";
import { withRequestSignal } from "../middleware/requestContext.js";
import type { ProgressStore } from "../progressStore.js";
import { UnsafeUrlError } from "../security/urlGuard.js";
import {
  createUpload,
  deleteUpload,
  getUpload,
  getUploadCover,
  getUploadPages,
  getUploadPdf,
  listUploads,
  saveImportedDocument,
  updateUploadSection,
  updateUploadStructure,
} from "../uploads.js";
import { resolveSarvamKey } from "../userKeys.js";
import {
  fetchFullSacredVerse,
  fetchVisvarupaChapter,
  fetchVisvarupaVerseByLocus,
  fetchVisvarupaVerses,
  searchVisvarupaCanon,
} from "../visvarupa.js";
import { readBookIdParam } from "./helpers.js";

const readingProgressSchema = z.object({
  currentPage: z.number().int().min(1).max(10_000),
  totalPages: z.number().int().min(1).max(10_000),
  completed: z.boolean().default(false),
});

const structureUpdateSchema = z.object({
  storyStartPage: z.number().int().min(1).max(10_000),
  storyEndPage: z.number().int().min(1).max(10_000).optional(),
});

const uploadSectionSchema = z.object({
  section: z
    .string()
    .max(256)
    .refine((value) => !/\p{Cc}/u.test(value))
    .transform((value) => value.normalize("NFKC").trim().replace(/\s+/g, " "))
    .pipe(
      z
        .string()
        .min(1)
        .max(UPLOAD_SECTION_NAME_LIMIT)
        .refine((value) => !["unfiled", "all uploads"].includes(value.toLowerCase()))
    )
    .nullable(),
});

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 20 * 1024 * 1024, files: 1, fields: 0 },
});

const importUpload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 20 * 1024 * 1024, files: 1, fields: 8, fieldSize: 2048 },
});

const importSectionFieldSchema = z
  .string()
  .max(256)
  .refine((value) => !/\p{Cc}/u.test(value))
  .transform((value) => value.normalize("NFKC").trim().replace(/\s+/g, " "))
  .pipe(
    z
      .string()
      .min(1)
      .max(UPLOAD_SECTION_NAME_LIMIT)
      .refine((value) => !["unfiled", "all uploads"].includes(value.toLowerCase()))
  );

const importMetadataSchema = z.object({
  title: z.string().trim().min(1).max(160).optional(),
  author: z.string().trim().min(1).max(120).optional(),
  section: importSectionFieldSchema.optional(),
});

function parseImportMetadata(raw: unknown):
  | {
      ok: true;
      data: { title?: string; author?: string; section?: string | null };
    }
  | { ok: false; error: string } {
  if (!raw || typeof raw !== "object") return { ok: true, data: {} };
  const record = raw as Record<string, unknown>;
  for (const key of ["title", "author", "section"] as const) {
    const value = record[key];
    if (value !== undefined && typeof value !== "string") {
      return {
        ok: false,
        error: `Invalid import metadata. Provide at most one "${key}" value as text.`,
      };
    }
  }
  const cleaned = {
    title: typeof record.title === "string" && record.title.trim() ? record.title : undefined,
    author: typeof record.author === "string" && record.author.trim() ? record.author : undefined,
    section:
      typeof record.section === "string" && record.section.trim() ? record.section : undefined,
  };
  const parsed = importMetadataSchema.safeParse(cleaned);
  if (!parsed.success) {
    return {
      ok: false,
      error: `Invalid import metadata. Section names must be 1–${UPLOAD_SECTION_NAME_LIMIT} characters and cannot be "All uploads" or "Unfiled".`,
    };
  }
  const section =
    parsed.data.section?.toLowerCase() === RESEARCH_UPLOAD_SECTION.toLowerCase()
      ? RESEARCH_UPLOAD_SECTION
      : parsed.data.section;
  return {
    ok: true,
    data: {
      ...(parsed.data.title ? { title: parsed.data.title } : {}),
      ...(parsed.data.author ? { author: parsed.data.author } : {}),
      ...(section ? { section } : {}),
    },
  };
}

export function createBooksRouter(options: {
  config: AppConfig;
  progressStore: ProgressStore;
  limiter: RateLimiter;
}) {
  const router = Router();
  const { config, progressStore, limiter } = options;

  router.get("/catalog", (_req, res) => res.json(books));
  router.get("/books", async (_req, res) =>
    res.json([...books, ...(await listUploads(res.locals.owner))])
  );

  router.get("/books/:id/visvarupa", limiter.rateLimit(60, "visvarupa"), async (req, res) => {
    const bookId = readBookIdParam(req.params.id);
    const book = getBookById(bookId);
    if (!book) {
      res.status(404).json({ error: "Book not found." });
      return;
    }
    if (!book.mcpCorpus) {
      res.json({ refs: [], source: "local-only" });
      return;
    }
    const rawLocus = typeof req.query.locus === "string" ? req.query.locus.trim() : "";
    const rawQuery = typeof req.query.q === "string" ? req.query.q.trim().slice(0, 200) : "";
    if (rawLocus) {
      const ref = await fetchVisvarupaVerseByLocus(book, rawLocus, { timeoutMs: 3_000 });
      res.json({ refs: ref ? [ref] : [], source: ref ? "visvarupa-live" : "fallback" });
      return;
    }
    if (rawQuery) {
      const refs = await fetchVisvarupaVerses(book, rawQuery, { timeoutMs: 3_000 });
      res.json({ refs, source: refs.length ? "visvarupa-live" : "fallback" });
      return;
    }
    res.status(400).json({ error: "Provide either a locus or q parameter." });
  });

  router.get("/books/:id/sacred/overview", (req, res) => {
    const book = getBookById(readBookIdParam(req.params.id));
    if (!book) {
      res.status(404).json({ error: "Book not found." });
      return;
    }
    const overview = getSacredOverview(book);
    if (!overview) {
      res.status(404).json({ error: "Not a sacred text." });
      return;
    }
    res.json(overview);
  });

  router.get(
    "/books/:id/sacred/chapter",
    limiter.rateLimit(60, "sacred-chapter"),
    async (req, res) => {
      const book = getBookById(readBookIdParam(req.params.id));
      if (!book?.mcpCorpus) {
        res.status(404).json({ error: "Sacred text not found." });
        return;
      }
      const path = typeof req.query.path === "string" ? req.query.path.trim() : "";
      if (!path) {
        res.status(400).json({ error: "Missing chapter path." });
        return;
      }
      const startVerse = Number.parseInt(String(req.query.start ?? "1"), 10);
      const limit = Number.parseInt(String(req.query.limit ?? "25"), 10);
      const locusPrefix =
        typeof req.query.prefix === "string" ? req.query.prefix.trim() : undefined;
      await withRequestSignal(res, async (signal) => {
        const chapter = await fetchVisvarupaChapter(book, path, {
          locusPrefix,
          startVerse: Number.isFinite(startVerse) ? startVerse : 1,
          limit: Number.isFinite(limit) ? limit : 25,
          signal,
        });
        if (!signal.aborted) res.json(chapter);
      });
    }
  );

  router.get("/books/:id/sacred/verse", limiter.rateLimit(90, "sacred-verse"), async (req, res) => {
    const book = getBookById(readBookIdParam(req.params.id));
    if (!book?.mcpCorpus) {
      res.status(404).json({ error: "Sacred text not found." });
      return;
    }
    const locus = typeof req.query.locus === "string" ? req.query.locus.trim() : "";
    if (!locus) {
      res.status(400).json({ error: "Missing locus parameter." });
      return;
    }
    await withRequestSignal(res, async (signal) => {
      const verse = await fetchFullSacredVerse(book, locus, { timeoutMs: 4_000, signal });
      if (signal.aborted) return;
      if (!verse) {
        res.status(404).json({ error: "Verse not found or Viśvarūpa is unreachable." });
        return;
      }
      res.json({ verse });
    });
  });

  router.get(
    "/books/:id/sacred/search",
    limiter.rateLimit(60, "sacred-search"),
    async (req, res) => {
      const book = getBookById(readBookIdParam(req.params.id));
      if (!book?.mcpCorpus) {
        res.status(404).json({ error: "Sacred text not found." });
        return;
      }
      const q = typeof req.query.q === "string" ? req.query.q.trim() : "";
      if (!q) {
        res.status(400).json({ error: "Missing q query parameter." });
        return;
      }
      await withRequestSignal(res, async (signal) => {
        const results = await searchVisvarupaCanon(book, q, { signal });
        if (!signal.aborted) res.json(results);
      });
    }
  );

  router.get("/books/:id/reading", async (req, res) => {
    const uploaded = await getUpload(res.locals.owner, readBookIdParam(req.params.id));
    if (!uploaded) {
      res.status(404).json({ error: "Uploaded book not found." });
      return;
    }
    const pages = uploaded.pages
      .filter((page) => page.text.trim())
      .map((page) => ({
        title: `PDF page ${page.page}`,
        text: page.text.replace(/\r\n/g, "\n").trim(),
        page: page.page,
      }));
    res.json({ pages, structure: uploaded.book.structure });
  });

  router.get("/books/:id/pdf", async (req, res) => {
    const bookId = readBookIdParam(req.params.id);
    const pdf = await getUploadPdf(res.locals.owner, bookId);
    if (!pdf) {
      res.status(404).json({ error: "Original PDF not available for this book." });
      return;
    }
    res.setHeader("Content-Type", "application/pdf");
    res.setHeader("Accept-Ranges", "bytes");
    res.setHeader("X-Content-Type-Options", "nosniff");
    res.setHeader("Cache-Control", "private, max-age=3600");

    const range = req.headers.range;
    if (typeof range === "string" && /^bytes=\d*-\d*$/.test(range)) {
      const [rawStart, rawEnd] = range.slice(6).split("-");
      if (!rawStart && !rawEnd) {
        res.setHeader("Content-Range", `bytes */${pdf.length}`);
        res.status(416).end();
        return;
      }
      let start: number;
      let end: number;
      if (!rawStart && rawEnd) {
        const suffix = Number.parseInt(rawEnd, 10);
        if (!Number.isInteger(suffix) || suffix <= 0 || pdf.length === 0) {
          res.setHeader("Content-Range", `bytes */${pdf.length}`);
          res.status(416).end();
          return;
        }
        start = Math.max(0, pdf.length - suffix);
        end = pdf.length - 1;
      } else {
        start = Number.parseInt(rawStart, 10);
        end = rawEnd ? Number.parseInt(rawEnd, 10) : pdf.length - 1;
      }
      if (
        !Number.isInteger(start) ||
        !Number.isInteger(end) ||
        start < 0 ||
        end < start ||
        start >= pdf.length
      ) {
        res.setHeader("Content-Range", `bytes */${pdf.length}`);
        res.status(416).end();
        return;
      }
      const clampedEnd = Math.min(end, pdf.length - 1);
      res.status(206);
      res.setHeader("Content-Range", `bytes ${start}-${clampedEnd}/${pdf.length}`);
      res.setHeader("Content-Length", String(clampedEnd - start + 1));
      res.send(pdf.subarray(start, clampedEnd + 1));
      return;
    }
    res.setHeader("Content-Length", String(pdf.length));
    res.send(pdf);
  });

  router.get("/books/:id/progress", async (req, res) => {
    const bookId = readBookIdParam(req.params.id);
    const progress = await progressStore.get(res.locals.owner, bookId);
    res.json({ progress, persistent: progressStore.persistent });
  });

  router.put("/books/:id/progress", limiter.rateLimit(60, "reading-progress"), async (req, res) => {
    const parsed = readingProgressSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: "Provide valid reading progress values." });
      return;
    }
    const bookId = readBookIdParam(req.params.id);
    const currentPage = Math.min(parsed.data.currentPage, parsed.data.totalPages);
    const saved = await progressStore.save(res.locals.owner, bookId, {
      currentPage,
      totalPages: parsed.data.totalPages,
      completed: parsed.data.completed || currentPage >= parsed.data.totalPages,
    });
    res.json({ progress: saved, persistent: progressStore.persistent });
  });

  router.patch(
    "/books/:id/structure",
    limiter.rateLimit(20, "book-structure"),
    async (req, res) => {
      const parsed = structureUpdateSchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: "Provide valid story start/end page numbers." });
        return;
      }
      const bookId = readBookIdParam(req.params.id);
      const updated = await updateUploadStructure(
        res.locals.owner,
        bookId,
        parsed.data.storyStartPage,
        parsed.data.storyEndPage
      );
      if (!updated) {
        res.status(404).json({ error: "Uploaded book not found." });
        return;
      }
      res.json(updated);
    }
  );

  router.patch(
    "/books/:id/upload-section",
    limiter.rateLimit(30, "upload-section"),
    async (req, res) => {
      const parsed = uploadSectionSchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({
          error: `Choose a section name between 1 and ${UPLOAD_SECTION_NAME_LIMIT} characters. All uploads and Unfiled are reserved names.`,
        });
        return;
      }
      const { section } = parsed.data;
      const label =
        section?.toLowerCase() === RESEARCH_UPLOAD_SECTION.toLowerCase()
          ? RESEARCH_UPLOAD_SECTION
          : section;
      const updated = await updateUploadSection(
        res.locals.owner,
        readBookIdParam(req.params.id),
        label
      );
      if (!updated) {
        res.status(404).json({ error: "Uploaded book not found." });
        return;
      }
      res.json(updated);
    }
  );

  router.get("/books/:id/cover", async (req, res) => {
    const cover = await getUploadCover(res.locals.owner, readBookIdParam(req.params.id));
    if (!cover) {
      res.status(404).json({ error: "Cover not found." });
      return;
    }
    res.setHeader("Content-Type", cover.mime);
    res.setHeader("Cache-Control", "private, max-age=86400");
    res.send(cover.data);
  });

  router.get("/books/:id/pages", async (req, res) => {
    const bookId = readBookIdParam(req.params.id);
    const rawPdfPage =
      typeof req.query.pdfPage === "string" ? Number.parseInt(req.query.pdfPage, 10) : NaN;
    if (Number.isFinite(rawPdfPage) && rawPdfPage >= 1) {
      const data = await getUploadPages(res.locals.owner, bookId, 1, 1, {
        pdfPage: Math.min(2_147_483_647, rawPdfPage),
      });
      if (!data) {
        res.status(404).json({ error: "Uploaded book pages not found." });
        return;
      }
      res.json(data);
      return;
    }
    const rawPage = Number.parseInt(typeof req.query.page === "string" ? req.query.page : "1", 10);
    const rawLimit = Number.parseInt(
      typeof req.query.limit === "string" ? req.query.limit : "1",
      10
    );
    const limit = Number.isFinite(rawLimit) ? Math.min(10, Math.max(1, rawLimit)) : 1;
    const requestedPage = Number.isFinite(rawPage)
      ? Math.min(2_147_483_647, Math.max(1, rawPage))
      : 1;
    const data = await getUploadPages(res.locals.owner, bookId, requestedPage, limit);
    if (!data) {
      res.status(404).json({ error: "Uploaded book pages not found." });
      return;
    }
    res.json(data);
  });

  router.delete("/books/:id", async (req, res) => {
    const bookId = readBookIdParam(req.params.id);
    const deleted = await deleteUpload(res.locals.owner, bookId);
    if (!deleted) {
      res.status(404).json({ error: "Uploaded book not found." });
      return;
    }
    res.json({ deleted: true, id: bookId });
  });

  router.post(
    "/books/upload",
    limiter.rateLimit(10, "upload"),
    upload.single("file"),
    async (req, res) => {
      if (!req.file) {
        res.status(400).json({ error: "Select a PDF to upload." });
        return;
      }
      const apiKey = resolveSarvamKey(res.locals.owner, config.sarvamApiKey);
      res
        .status(201)
        .json(
          await createUpload(res.locals.owner, req.file, { apiKey, sarvamMode: config.sarvamMode })
        );
    }
  );

  const webImportSchema = z.object({
    url: z.string().trim().url().max(2048),
    title: z.string().trim().min(1).max(160).optional(),
    author: z.string().trim().min(1).max(120).optional(),
    section: importSectionFieldSchema.optional(),
  });

  router.post(
    "/books/import",
    limiter.rateLimit(15, "document-import"),
    (req, res, next) => {
      if (req.is("multipart/form-data")) {
        importUpload.single("file")(req, res, next);
        return;
      }
      next();
    },
    async (req, res) => {
      try {
        if (req.file) {
          const metadata = parseImportMetadata(req.body);
          if (!metadata.ok) {
            res.status(400).json({ error: metadata.error });
            return;
          }
          const document = await parseDocument({
            filename: req.file.originalname,
            mimeType: req.file.mimetype,
            bytes: req.file.buffer,
          });
          const book = await saveImportedDocument(res.locals.owner, document, metadata.data);
          const persistedChunks = chunkDocumentPages(book.id, document.pages);
          res.status(201).json({
            book,
            document,
            chunks: persistedChunks,
            importedAt: book.createdAt ?? new Date().toISOString(),
          });
          return;
        }
        const parsed = webImportSchema.safeParse(req.body);
        if (!parsed.success) {
          res.status(400).json({
            error:
              "Upload a DOCX, EPUB, Markdown, or TXT file, or pass JSON { url } to import a web article.",
          });
          return;
        }
        const document = await fetchAndParseWebArticle(parsed.data.url);
        const section =
          parsed.data.section?.toLowerCase() === RESEARCH_UPLOAD_SECTION.toLowerCase()
            ? RESEARCH_UPLOAD_SECTION
            : parsed.data.section;
        const book = await saveImportedDocument(res.locals.owner, document, {
          title: parsed.data.title,
          author: parsed.data.author,
          section,
        });
        const chunks = chunkDocumentPages(book.id, document.pages);
        res.status(201).json({
          book,
          document,
          chunks,
          importedAt: book.createdAt ?? new Date().toISOString(),
        });
      } catch (error) {
        if (error instanceof UnsafeUrlError) {
          res.status(400).json({ error: error.message });
          return;
        }
        if (error instanceof DocumentParseError) {
          res.status(error.status).json({ error: error.message });
          return;
        }
        throw error;
      }
    }
  );

  return router;
}
