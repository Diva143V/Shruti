import { createHash } from "node:crypto";
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import type { Book, SourcePassage } from "@book-tale/shared";
import { books } from "./books.js";
import { createPostgresPool, runWithTransaction } from "./db.js";
import { analyzePdfStructure } from "./pdfStructure.js";
import { VOICE_OPTIONS } from "./voiceCatalog.js";

const QA_UPLOAD_TITLES = new Set(["A Shared Garden", "Cover Sample Book"]);

function loadRootEnv(): void {
  if (!process.env.MEMORY_DATABASE_URL && existsSync(".env") && typeof process.loadEnvFile === "function") {
    process.loadEnvFile(".env");
  }
}

function hashOwner(owner: string): string {
  return createHash("sha256").update(owner.trim()).digest("hex");
}

function stripNullBytesJson(value: unknown): string {
  // Postgres jsonb strictly rejects \u0000 escape sequences produced by some PDF extractors.
  return JSON.stringify(value).replaceAll("\\u0000", "");
}

function readLocalRealUploads(uploadsRoot = "data/uploads"): {
  ownerHash: string;
  book: Book;
  pages: SourcePassage[];
  coverMime: string | null;
  coverData: Buffer | null;
  pdfData: Buffer | null;
}[] {
  if (!existsSync(uploadsRoot)) return [];
  const results: {
    ownerHash: string;
    book: Book;
    pages: SourcePassage[];
    coverMime: string | null;
    coverData: Buffer | null;
    pdfData: Buffer | null;
  }[] = [];

  for (const owner of readdirSync(uploadsRoot)) {
    if (!/^[a-f0-9]{64}$/i.test(owner)) continue;
    const ownerDir = join(uploadsRoot, owner);
    let ids: string[];
    try {
      ids = readdirSync(ownerDir);
    } catch {
      continue;
    }
    for (const id of ids) {
      const metaPath = join(ownerDir, id, "book.json");
      if (!existsSync(metaPath)) continue;
      let parsed: { book?: Book; pages?: SourcePassage[] };
      try {
        parsed = JSON.parse(readFileSync(metaPath, "utf8")) as { book?: Book; pages?: SourcePassage[] };
      } catch {
        continue;
      }
      if (!parsed.book || !Array.isArray(parsed.pages)) continue;
      if (QA_UPLOAD_TITLES.has(parsed.book.title)) continue;

      let coverMime: string | null = null;
      let coverData: Buffer | null = null;
      const jpgPath = join(ownerDir, id, "cover.jpg");
      const pngPath = join(ownerDir, id, "cover.png");
      if (existsSync(jpgPath)) {
        coverMime = "image/jpeg";
        coverData = readFileSync(jpgPath);
      } else if (existsSync(pngPath)) {
        coverMime = "image/png";
        coverData = readFileSync(pngPath);
      }

      const pdfPath = join(ownerDir, id, "original.pdf");
      const pdfData = existsSync(pdfPath) ? readFileSync(pdfPath) : null;

      results.push({
        ownerHash: hashOwner(owner),
        book: parsed.book,
        pages: parsed.pages,
        coverMime,
        coverData,
        pdfData,
      });
    }
  }
  return results;
}

async function main(): Promise<void> {
  loadRootEnv();
  const dbUrl = process.env.MEMORY_DATABASE_URL?.trim();
  if (!dbUrl) {
    console.error("MEMORY_DATABASE_URL is not set. Add it to your root .env and try again.");
    process.exitCode = 1;
    return;
  }

  const pool = createPostgresPool(dbUrl);
  try {
    const localUploads = readLocalRealUploads();

    await runWithTransaction(pool, async (client) => {
      for (let i = 0; i < books.length; i += 1) {
        const book = books[i];
        const collection =
          book.collection ?? (book.coverIndex !== undefined ? "classics" : "modern");
        await client.query(
          `INSERT INTO public.book_tale_catalog_books
             (id, title, author, genre, collection, mcp_corpus, card_version, cover_url, sort_order, data, updated_at)
           VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10::jsonb, now())
           ON CONFLICT (id) DO UPDATE SET
             title = EXCLUDED.title,
             author = EXCLUDED.author,
             genre = EXCLUDED.genre,
             collection = EXCLUDED.collection,
             mcp_corpus = EXCLUDED.mcp_corpus,
             card_version = EXCLUDED.card_version,
             cover_url = EXCLUDED.cover_url,
             sort_order = EXCLUDED.sort_order,
             data = EXCLUDED.data,
             updated_at = now()`,
          [
            book.id,
            book.title,
            book.author,
            book.genre,
            collection,
            book.mcpCorpus ?? null,
            book.cardVersion ?? null,
            book.coverUrl ?? null,
            i,
            JSON.stringify(book),
          ]
        );
      }

      for (let i = 0; i < VOICE_OPTIONS.models.length; i += 1) {
        const model = VOICE_OPTIONS.models[i];
        await client.query(
          `INSERT INTO public.book_tale_voice_models
             (id, label, default_speaker, supports_custom_speaker, supports_temperature, transport_note, speaker_count, speakers, sort_order, updated_at)
           VALUES ($1, $2, $3, $4, $5, $6, $7, $8::jsonb, $9, now())
           ON CONFLICT (id) DO UPDATE SET
             label = EXCLUDED.label,
             default_speaker = EXCLUDED.default_speaker,
             supports_custom_speaker = EXCLUDED.supports_custom_speaker,
             supports_temperature = EXCLUDED.supports_temperature,
             transport_note = EXCLUDED.transport_note,
             speaker_count = EXCLUDED.speaker_count,
             speakers = EXCLUDED.speakers,
             sort_order = EXCLUDED.sort_order,
             updated_at = now()`,
          [
            model.id,
            model.label,
            model.defaultSpeaker,
            Boolean(model.supportsCustomSpeaker),
            model.supportsTemperature !== false,
            model.transportNote ?? null,
            model.speakers.length,
            JSON.stringify(model.speakers),
            i,
          ]
        );
      }

      for (let i = 0; i < VOICE_OPTIONS.languages.length; i += 1) {
        const lang = VOICE_OPTIONS.languages[i];
        await client.query(
          `INSERT INTO public.book_tale_voice_languages (code, label, sort_order, updated_at)
           VALUES ($1, $2, $3, now())
           ON CONFLICT (code) DO UPDATE SET
             label = EXCLUDED.label,
             sort_order = EXCLUDED.sort_order,
             updated_at = now()`,
          [lang.code, lang.label, i]
        );
      }

      for (const upload of localUploads) {
        const structure = await analyzePdfStructure(upload.pages, {
          title: upload.book.title,
          author: upload.book.author,
          totalPages: upload.book.pageCount,
          mode: "demo",
        });
        const enrichedBook: Book = {
          ...upload.book,
          structure,
          hasPdfBinary: Boolean(upload.pdfData),
        };
        await client.query(
          `INSERT INTO public.book_tale_uploads
             (owner_hash, id, created_at, book, pages, cover_mime, cover_data)
           VALUES ($1, $2, $3::timestamptz, $4::jsonb, $5::jsonb, $6, $7)
           ON CONFLICT (owner_hash, id) DO UPDATE SET
             book = EXCLUDED.book`,
          [
            upload.ownerHash,
            enrichedBook.id,
            enrichedBook.createdAt || new Date().toISOString(),
            stripNullBytesJson(enrichedBook),
            stripNullBytesJson(upload.pages),
            upload.coverMime,
            upload.coverData,
          ]
        );
        if (upload.pdfData && upload.pdfData.byteLength > 0) {
          await client.query(
            `INSERT INTO public.book_tale_upload_files
               (owner_hash, id, mime, byte_size, pdf_data)
             VALUES ($1, $2, 'application/pdf', $3, $4)
             ON CONFLICT (owner_hash, id) DO UPDATE SET
               byte_size = EXCLUDED.byte_size,
               pdf_data = EXCLUDED.pdf_data`,
            [upload.ownerHash, enrichedBook.id, upload.pdfData.byteLength, upload.pdfData]
          );
        }
        console.log(
          `Analyzed "${enrichedBook.title}": storyStartPage=${structure.storyStartPage}, storyEndPage=${structure.storyEndPage}, frontMatter=${structure.frontMatterPages.length}, backMatter=${structure.backMatterPages.length}, pdfBytes=${upload.pdfData?.byteLength ?? 0}`
        );
      }
    });

    console.log(
      `Seeded Supabase: ${books.length} catalog books, ${VOICE_OPTIONS.models.length} voice models, ${VOICE_OPTIONS.languages.length} languages, ${localUploads.length} real local upload(s).`
    );
  } finally {
    await pool.end();
  }
}

void main();
