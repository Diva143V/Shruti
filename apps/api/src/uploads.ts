import { randomUUID } from "node:crypto";
import { cp, mkdir, readdir, readFile, rename, rm, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import type { Book, BookPagesResponse, SourcePassage } from "@book-tale/shared";
import { chunkText, RESEARCH_UPLOAD_SECTION } from "@book-tale/shared";
import { PDFParse } from "pdf-parse";
import { inferAudioProfileForUpload } from "./bookAudioProfiles.js";
import { books as catalogBooks } from "./books.js";
import { callChatModel, mode } from "./debate.js";
import type { ParsedDocument } from "./ingestion/types.js";
import { classifyPdfDocument } from "./pdfDocumentKind.js";
import { analyzePdfStructure } from "./pdfStructure.js";
import { extractPdfPagesAndOutline } from "./pdfTextExtractor.js";
import { detectFileFormat, validateMagicBytes } from "./security/fileValidation.js";
import type { UploadMetadataPatch, UploadStore } from "./uploadStore.js";
import { generateUploadTemplate } from "./uploadTemplate.js";

let uploadStore: UploadStore | undefined;

export function setUploadStore(store: UploadStore | undefined): void {
  uploadStore = store;
}

const root =
  process.env.UPLOAD_DIR || fileURLToPath(new URL("../../../data/uploads", import.meta.url));
const MAX_COVER_BYTES = 4 * 1024 * 1024;
const UUID_RE = /^[a-f0-9-]{36}$/;
const pendingMetadataWrites = new Map<string, Promise<Book | undefined>>();

export interface UploadedBook {
  book: Book;
  pages: SourcePassage[];
}

export class UploadError extends Error {}

async function commitDirectory(temporary: string, target: string): Promise<void> {
  // On Windows, Defender/indexers can briefly hold handles inside a new directory
  // and cause rename() to fail with EPERM/EBUSY. Retry briefly, then copy+remove.
  for (let attempt = 0; attempt < 5; attempt += 1) {
    try {
      await rename(temporary, target);
      return;
    } catch (error) {
      const code = (error as NodeJS.ErrnoException).code;
      if (code !== "EPERM" && code !== "EBUSY" && code !== "EACCES") {
        throw error;
      }
      await new Promise((resolve) => setTimeout(resolve, 60 * (attempt + 1)));
    }
  }
  await cp(temporary, target, { recursive: true });
  await rm(temporary, { recursive: true, force: true });
}

function detectImageFormat(
  bytes: Uint8Array
): { ext: "png" | "jpg"; mime: "image/png" | "image/jpeg" } | null {
  const detected = detectFileFormat(bytes);
  if (detected?.kind === "png") return { ext: "png", mime: "image/png" };
  if (detected?.kind === "jpeg") return { ext: "jpg", mime: "image/jpeg" };
  return null;
}

async function extractCoverImage(
  parser: PDFParse
): Promise<{ data: Uint8Array; ext: "png" | "jpg"; mime: "image/png" | "image/jpeg" } | null> {
  try {
    const images = await parser.getImage({
      first: 1,
      last: 1,
      imageThreshold: 120,
      imageBuffer: true,
    });
    const candidates = (images.pages[0]?.images ?? []).filter((img) => {
      if (img.width < 240 || img.height < 240) return false;
      const ratio = img.width / img.height;
      return ratio >= 0.45 && ratio <= 1.8;
    });
    if (candidates.length === 0) return null;

    // Prefer rendered page 1 screenshot so overlaid cover typography stays intact.
    try {
      const shot = await parser.getScreenshot({ first: 1, last: 1, scale: 1.25 });
      const pageData = shot.pages[0]?.data;
      if (pageData && pageData.length > 0 && pageData.length <= MAX_COVER_BYTES) {
        const format = detectImageFormat(pageData);
        if (format) return { data: pageData, ...format };
      }
    } catch {
      // Fall back to largest embedded image below.
    }

    candidates.sort((a, b) => b.width * b.height - a.width * a.height);
    for (const candidate of candidates) {
      if (candidate.data.length > 0 && candidate.data.length <= MAX_COVER_BYTES) {
        const format = detectImageFormat(candidate.data);
        if (format) return { data: candidate.data, ...format };
      }
    }
    return null;
  } catch {
    return null;
  }
}

export async function listUploads(owner: string): Promise<Book[]> {
  if (uploadStore) return uploadStore.list(owner);
  const directory = join(root, owner);
  await mkdir(directory, { recursive: true });
  const names = await readdir(directory);
  const records = await Promise.all(
    names
      .filter((name) => UUID_RE.test(name))
      .map(async (id) => {
        const record: UploadedBook = JSON.parse(
          await readFile(join(directory, id, "book.json"), "utf8")
        );
        return record.book;
      })
  );
  return records.sort((a, b) => (b.createdAt || "").localeCompare(a.createdAt || ""));
}

export async function getUpload(owner: string, id: string): Promise<UploadedBook | undefined> {
  if (!UUID_RE.test(id)) return undefined;
  if (uploadStore) return uploadStore.get(owner, id);
  try {
    return JSON.parse(await readFile(join(root, owner, id, "book.json"), "utf8"));
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") return undefined;
    throw error;
  }
}

export async function getUploadPages(
  owner: string,
  id: string,
  requestedPage: number,
  limit: number,
  options: { pdfPage?: number } = {}
): Promise<BookPagesResponse | undefined> {
  if (!UUID_RE.test(id)) return undefined;
  if (options.pdfPage !== undefined) {
    if (uploadStore?.getPageByPdfNumber) {
      return uploadStore.getPageByPdfNumber(owner, id, options.pdfPage);
    }
    const uploaded = await getUpload(owner, id);
    if (!uploaded) return undefined;
    const match = uploaded.pages.find((entry) => entry.page === options.pdfPage);
    return {
      bookId: id,
      pageCount: uploaded.pages.length,
      page: options.pdfPage,
      pages: match ? [match] : [],
    };
  }
  if (uploadStore?.getPages) return uploadStore.getPages(owner, id, requestedPage, limit);
  const uploaded = await getUpload(owner, id);
  if (!uploaded) return undefined;
  const pageCount = uploaded.pages.length;
  const page = Math.max(1, Math.min(requestedPage, pageCount));
  return { bookId: id, pageCount, page, pages: uploaded.pages.slice(page - 1, page - 1 + limit) };
}

export async function getUploadCover(
  owner: string,
  id: string
): Promise<{ data: Buffer; mime: string } | undefined> {
  if (!UUID_RE.test(id)) return undefined;
  if (uploadStore) return uploadStore.getCover(owner, id);
  const dir = join(root, owner, id);
  for (const candidate of [
    { file: "cover.png", mime: "image/png" },
    { file: "cover.jpg", mime: "image/jpeg" },
  ]) {
    try {
      const data = await readFile(join(dir, candidate.file));
      return { data, mime: candidate.mime };
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== "ENOENT") throw error;
    }
  }
  return undefined;
}

export async function getUploadPdf(owner: string, id: string): Promise<Buffer | undefined> {
  if (!UUID_RE.test(id)) return undefined;
  if (uploadStore?.getPdf) return uploadStore.getPdf(owner, id);
  try {
    return await readFile(join(root, owner, id, "original.pdf"));
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") return undefined;
    throw error;
  }
}

async function updateUploadMetadata(
  owner: string,
  id: string,
  patch: UploadMetadataPatch
): Promise<Book | undefined> {
  if (!UUID_RE.test(id)) return undefined;
  if (uploadStore) return uploadStore.updateBookMeta?.(owner, id, patch);

  const bookPath = join(root, owner, id, "book.json");
  const previous = pendingMetadataWrites.get(bookPath);
  const write = (async () => {
    await previous?.catch(() => undefined);
    const record = await getUpload(owner, id);
    if (!record) return undefined;
    const book = { ...record.book, ...patch };
    const temporary = join(root, owner, id, `.book-${randomUUID()}.json`);
    try {
      await writeFile(temporary, JSON.stringify({ ...record, book }));
      await rename(temporary, bookPath);
      return book;
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code === "ENOENT") return undefined;
      throw error;
    } finally {
      await rm(temporary, { force: true });
    }
  })();
  pendingMetadataWrites.set(bookPath, write);
  try {
    return await write;
  } finally {
    if (pendingMetadataWrites.get(bookPath) === write) pendingMetadataWrites.delete(bookPath);
  }
}

export function updateUploadSection(owner: string, id: string, uploadSection: string | null) {
  return updateUploadMetadata(owner, id, { uploadSection });
}

export async function updateUploadStructure(
  owner: string,
  id: string,
  storyStartPage: number,
  storyEndPage?: number
): Promise<Book | undefined> {
  if (!UUID_RE.test(id)) return undefined;
  const uploaded = await getUpload(owner, id);
  if (!uploaded) return undefined;
  const totalPages = Math.max(
    uploaded.book.pageCount ?? 0,
    uploaded.pages.length > 0 ? uploaded.pages[uploaded.pages.length - 1].page : 1,
    1
  );
  const clampedStart = Math.max(1, Math.min(storyStartPage, totalPages));
  const clampedEnd = Math.max(
    clampedStart,
    Math.min(storyEndPage ?? uploaded.book.structure?.storyEndPage ?? totalPages, totalPages)
  );
  const frontMatterPages: number[] = [];
  for (let p = 1; p < clampedStart; p += 1) frontMatterPages.push(p);
  const backMatterPages: number[] = [];
  for (let p = clampedEnd + 1; p <= totalPages; p += 1) backMatterPages.push(p);

  return updateUploadMetadata(owner, id, {
    structure: {
      storyStartPage: clampedStart,
      storyEndPage: clampedEnd,
      frontMatterPages,
      backMatterPages,
      confidence: "high",
      reason: `Custom start page set to page ${clampedStart}.`,
      source: "user",
    },
  });
}

export async function deleteUpload(owner: string, id: string): Promise<boolean> {
  if (!UUID_RE.test(id)) return false;
  if (uploadStore) return uploadStore.remove(owner, id);
  const dir = join(root, owner, id);
  try {
    await readFile(join(dir, "book.json"));
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") return false;
    throw error;
  }
  await rm(dir, { recursive: true, force: true });
  return true;
}

export async function createUpload(
  owner: string,
  file: Express.Multer.File,
  options: { apiKey?: string; sarvamMode?: "demo" | "live" } = {}
): Promise<Book> {
  if (
    !file.originalname.toLowerCase().endsWith(".pdf") ||
    !validateMagicBytes(file.buffer, "pdf")
  ) {
    throw new UploadError("Choose a valid PDF file.");
  }

  const parser = new PDFParse({ data: new Uint8Array(file.buffer) });
  let record: UploadedBook;
  let cover: { data: Uint8Array; ext: "png" | "jpg"; mime: "image/png" | "image/jpeg" } | null =
    null;

  try {
    const extracted = await extractPdfPagesAndOutline(new Uint8Array(file.buffer), 600);
    if (extracted.totalPages > 600) {
      throw new UploadError(
        "This PDF has more than 600 pages. Upload a shorter book or an excerpt."
      );
    }
    const pages = extracted.pages;
    const length = pages.reduce((sum, page) => sum + page.text.length, 0);
    if (length < 80) {
      throw new UploadError(
        "We couldn't find readable text. Upload a text-based PDF. Scanned pages need OCR first."
      );
    }
    if (length > 3_000_000) {
      throw new UploadError("This PDF contains too much text. Upload a shorter excerpt.");
    }

    const title = extracted.info.title
      ? extracted.info.title.slice(0, 160)
      : file.originalname.replace(/\.pdf$/i, "").slice(0, 160);
    const author = extracted.info.author
      ? extracted.info.author.slice(0, 120)
      : "Your uploaded book";

    cover = await extractCoverImage(parser);
    const activeMode = options.sarvamMode ?? mode;
    const [template, structure] = await Promise.all([
      generateUploadTemplate({
        title,
        author,
        pages,
        catalogBooks,
        mode: activeMode,
        callModel: (prompt) =>
          callChatModel(prompt, [{ role: "user", content: "Generate the JSON debate card now." }], {
            maxTokens: 400,
            temperature: 0.3,
            timeoutMs: 20000,
            apiKey: options.apiKey,
          }),
      }),
      analyzePdfStructure(pages, {
        title,
        author,
        totalPages: extracted.totalPages,
        outline: extracted.outline,
        mode: activeMode,
        callModel: (systemPrompt, userContent) =>
          callChatModel(systemPrompt, [{ role: "user", content: userContent }], {
            maxTokens: 200,
            temperature: 0.1,
            timeoutMs: 12000,
            apiKey: options.apiKey,
          }),
      }),
    ]);

    const documentKind = classifyPdfDocument(pages, title, template.genre);
    const audioProfile = inferAudioProfileForUpload(title, template.genre, pages);
    const id = randomUUID();
    record = {
      book: {
        id,
        title,
        author,
        source: "upload",
        documentKind,
        uploadSection: documentKind === "research-paper" ? RESEARCH_UPLOAD_SECTION : null,
        genre: template.genre,
        thesis: template.thesis,
        starterPrompts: template.starterPrompts,
        connections: template.connections,
        templateSource: template.templateSource,
        coverUrl: cover ? `/api/books/${id}/cover` : undefined,
        pageCount: extracted.totalPages,
        createdAt: new Date().toISOString(),
        structure,
        hasPdfBinary: true,
        audioProfile,
        reference:
          template.templateSource === "auto"
            ? "Template drafted automatically from sampled pages of your PDF. Debate responses cite retrieved PDF pages."
            : "Relevant passages from your PDF will be used during the debate. Page references follow the PDF's page order.",
      },
      pages,
    };
  } catch (error) {
    if (error instanceof UploadError) throw error;
    throw new UploadError("This PDF couldn't be read. Try an unlocked, text-based PDF.");
  } finally {
    await parser.destroy();
  }

  if (uploadStore) {
    await uploadStore.save(
      owner,
      record,
      cover ? { data: cover.data, mime: cover.mime } : null,
      file.buffer
    );
    return record.book;
  }

  const directory = join(root, owner);
  await mkdir(directory, { recursive: true });
  const temporary = join(directory, ".pending-" + record.book.id);
  const targetDir = join(directory, record.book.id);
  await mkdir(temporary);
  try {
    await writeFile(join(temporary, "book.json"), JSON.stringify(record));
    await writeFile(join(temporary, "original.pdf"), file.buffer);
    if (cover) {
      await writeFile(join(temporary, `cover.${cover.ext}`), cover.data);
    }
    await commitDirectory(temporary, targetDir);
  } catch (error) {
    await rm(temporary, { recursive: true, force: true });
    await rm(targetDir, { recursive: true, force: true });
    throw error;
  }
  return record.book;
}

const IMPORT_FORMAT_GENRE: Record<ParsedDocument["format"], string> = {
  docx: "Document",
  epub: "Book",
  markdown: "Notes",
  txt: "Notes",
  web: "Web article",
};

function summarizeImportedThesis(pages: readonly SourcePassage[], title: string): string {
  const firstText = pages.map((page) => page.text.replace(/\s+/g, " ").trim()).find(Boolean);
  if (!firstText) {
    return `Imported notes for "${title}".`;
  }
  return firstText.length <= 280 ? firstText : `${firstText.slice(0, 277).trimEnd()}…`;
}

export async function saveImportedDocument(
  owner: string,
  document: ParsedDocument,
  metadata: { title?: string; author?: string; section?: string | null } = {}
): Promise<Book> {
  const pages: SourcePassage[] = document.pages
    .map((page) => {
      const body = page.text.replace(/\r\n/g, "\n").trim();
      const heading = page.title?.trim();
      const text = heading && !body.startsWith(heading) ? `${heading}\n\n${body}` : body;
      return text;
    })
    .filter((text) => text.length > 0)
    .map((text, index) => ({ page: index + 1, text }));

  if (pages.length === 0) {
    throw new UploadError("No readable content found to save.");
  }

  const title = (metadata.title?.trim() || document.title || "Imported Document").slice(0, 160);
  const author = (metadata.author?.trim() || document.author || "Imported author").slice(0, 120);
  const genre = IMPORT_FORMAT_GENRE[document.format] ?? "Document";
  const id = randomUUID();
  const reference = document.sourceUrl
    ? `Imported web article from ${document.sourceUrl}. Debate responses cite retrieved sections.`
    : `Imported ${document.format.toUpperCase()} document. Debate responses cite retrieved sections.`;

  const record: UploadedBook = {
    book: {
      id,
      title,
      author,
      source: "upload",
      documentKind: classifyPdfDocument(pages, title, genre),
      uploadSection: metadata.section ?? null,
      genre,
      thesis: summarizeImportedThesis(pages, title),
      starterPrompts: [
        `What is the central claim of "${title}"?`,
        `Where is the argument in "${title}" most vulnerable to a counterexample?`,
        `How does ${author}'s framing compare with another work in your library?`,
      ],
      templateSource: "default",
      pageCount: pages.length,
      createdAt: new Date().toISOString(),
      hasPdfBinary: false,
      audioProfile: inferAudioProfileForUpload(title, genre, pages),
      structure: {
        storyStartPage: 1,
        storyEndPage: pages.length,
        frontMatterPages: [],
        backMatterPages: [],
        confidence: "high",
        reason: `Imported ${document.format.toUpperCase()} sections.`,
        source: "heuristic",
      },
      reference,
    },
    pages,
  };

  if (uploadStore) {
    await uploadStore.save(owner, record, null, null);
    return record.book;
  }

  const directory = join(root, owner);
  await mkdir(directory, { recursive: true });
  const temporary = join(directory, `.pending-${record.book.id}`);
  const targetDir = join(directory, record.book.id);
  await mkdir(temporary);
  try {
    await writeFile(join(temporary, "book.json"), JSON.stringify(record));
    await commitDirectory(temporary, targetDir);
  } catch (error) {
    await rm(temporary, { recursive: true, force: true });
    await rm(targetDir, { recursive: true, force: true });
    throw error;
  }
  return record.book;
}

const STOPWORDS = new Set([
  "the",
  "and",
  "for",
  "that",
  "this",
  "with",
  "from",
  "are",
  "was",
  "were",
  "have",
  "has",
  "had",
  "not",
  "but",
  "what",
  "which",
  "who",
  "when",
  "where",
  "why",
  "how",
  "about",
  "into",
  "their",
  "there",
  "they",
  "them",
  "these",
  "those",
  "your",
  "you",
  "our",
  "should",
  "would",
  "could",
  "does",
  "did",
  "can",
  "will",
  "just",
  "more",
  "some",
  "any",
  "than",
  "then",
  "also",
  "been",
  // Debate-meta stopwords that otherwise match PDF headers/footers
  "book",
  "author",
  "page",
  "pages",
  "pdf",
  "agree",
  "disagree",
  "says",
  "say",
  "mean",
  "means",
  "think",
  "really",
  "chapter",
  "section",
  "passage",
  "quote",
  "claim",
  "reader",
  "readers",
  "text",
]);

function tokenizeWords(value: string): string[] {
  return value.toLowerCase().match(/[\p{L}\p{N}]{3,}/gu) || [];
}

function jaccardSimilarity(a: Set<string>, b: Set<string>): number {
  if (a.size === 0 || b.size === 0) return 0;
  let shared = 0;
  for (const token of a) {
    if (b.has(token)) shared += 1;
  }
  return shared / (a.size + b.size - shared);
}

export function selectPassages(pages: SourcePassage[], query: string): SourcePassage[] {
  const rawTerms = [...new Set(tokenizeWords(query))];
  const filteredTerms = rawTerms.filter((term) => !STOPWORDS.has(term));
  if (rawTerms.length > 0 && filteredTerms.length === 0) {
    return [];
  }
  const activeTerms = filteredTerms;

  const chunks = pages.flatMap((page) =>
    chunkText(page.text, 1200).map((text) => {
      const tokens = tokenizeWords(text);
      return { page: page.page, text, tokens, tokenSet: new Set(tokens) };
    })
  );

  const scored = chunks
    .map((chunk, index) => {
      let score = 0;
      if (activeTerms.length > 0) {
        const tf = new Map<string, number>();
        for (const token of chunk.tokens) {
          tf.set(token, (tf.get(token) ?? 0) + 1);
        }
        for (const term of activeTerms) {
          const hits = tf.get(term) ?? 0;
          if (hits > 0) {
            // Distinct term match + capped TF bonus so dense chunks outrank single mentions.
            score += 2 + Math.min(hits - 1, 3);
          }
        }
      }
      return { chunk, index, score };
    })
    .sort((a, b) => b.score - a.score || a.index - b.index);

  if (activeTerms.length > 0 && (scored[0]?.score ?? 0) === 0) {
    return [];
  }

  const selected: typeof scored = [];
  for (const candidate of scored) {
    if (activeTerms.length > 0 && candidate.score === 0) break;
    const isDuplicate = selected.some(
      (picked) =>
        picked.chunk.page === candidate.chunk.page &&
        jaccardSimilarity(picked.chunk.tokenSet, candidate.chunk.tokenSet) >= 0.72
    );
    if (isDuplicate) continue;
    selected.push(candidate);
    if (selected.length >= 5) break;
  }

  return selected.map((item) => ({ page: item.chunk.page, text: item.chunk.text }));
}
