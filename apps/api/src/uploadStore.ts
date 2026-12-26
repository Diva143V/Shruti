import { createHash } from "node:crypto";
import type pg from "pg";
import type { Book, BookPagesResponse, SourcePassage } from "@book-tale/shared";
import { runWithTransaction } from "./db.js";

function hashOwner(owner: string): string {
  return createHash("sha256").update(owner.trim()).digest("hex");
}

function stripNullBytesJson(value: unknown): string {
  // Postgres jsonb strictly rejects \u0000 escape sequences produced by some PDF extractors.
  return JSON.stringify(value).replaceAll("\\u0000", "");
}

export interface StoredUploadRecord {
  book: Book;
  pages: SourcePassage[];
}

export type UploadMetadataPatch = Partial<Pick<Book, "structure" | "uploadSection">>;

export interface UploadStore {
  list(owner: string): Promise<Book[]>;
  get(owner: string, id: string): Promise<StoredUploadRecord | undefined>;
  getPages?(owner: string, id: string, requestedPage: number, limit: number): Promise<BookPagesResponse | undefined>;
  getPageByPdfNumber?(owner: string, id: string, pdfPage: number): Promise<BookPagesResponse | undefined>;
  getCover(owner: string, id: string): Promise<{ data: Buffer; mime: string } | undefined>;
  getPdf?(owner: string, id: string): Promise<Buffer | undefined>;
  updateBookMeta?(owner: string, id: string, patch: UploadMetadataPatch): Promise<Book | undefined>;
  save(
    owner: string,
    record: StoredUploadRecord,
    cover: { data: Uint8Array; mime: string } | null,
    pdf?: Uint8Array | null
  ): Promise<void>;
  remove(owner: string, id: string): Promise<boolean>;
}

export async function createPostgresUploadStore(pool: pg.Pool): Promise<UploadStore> {
  await pool.query(`
    CREATE TABLE IF NOT EXISTS public.book_tale_uploads (
      owner_hash text NOT NULL,
      id text NOT NULL,
      created_at timestamptz NOT NULL DEFAULT now(),
      book jsonb NOT NULL,
      pages jsonb NOT NULL,
      cover_mime text,
      cover_data bytea,
      PRIMARY KEY (owner_hash, id)
    )
  `);
  await pool.query(`
    CREATE INDEX IF NOT EXISTS book_tale_uploads_owner_created_idx
      ON public.book_tale_uploads (owner_hash, created_at DESC)
  `);
  await pool.query(`
    CREATE TABLE IF NOT EXISTS public.book_tale_upload_files (
      owner_hash text NOT NULL,
      id text NOT NULL,
      mime text NOT NULL DEFAULT 'application/pdf',
      byte_size integer NOT NULL,
      pdf_data bytea NOT NULL,
      created_at timestamptz NOT NULL DEFAULT now(),
      PRIMARY KEY (owner_hash, id),
      FOREIGN KEY (owner_hash, id)
        REFERENCES public.book_tale_uploads (owner_hash, id)
        ON DELETE CASCADE
    )
  `);

  return {
    async list(owner) {
      const ownerHash = hashOwner(owner);
      const result = await pool.query(
        `SELECT book FROM public.book_tale_uploads
         WHERE owner_hash = $1
         ORDER BY created_at DESC`,
        [ownerHash]
      );
      return result.rows.map((row) => row.book as Book);
    },
    async get(owner, id) {
      const ownerHash = hashOwner(owner);
      const result = await pool.query(
        `SELECT book, pages FROM public.book_tale_uploads
         WHERE owner_hash = $1 AND id = $2`,
        [ownerHash, id]
      );
      if (!result.rows.length) return undefined;
      return {
        book: result.rows[0].book as Book,
        pages: result.rows[0].pages as SourcePassage[],
      };
    },
    async getPages(owner, id, requestedPage, limit) {
      const result = await pool.query<{ page_count: number; page: number; pages: SourcePassage[] }>(
        `WITH upload AS (
           SELECT pages, jsonb_array_length(pages) AS page_count
           FROM public.book_tale_uploads WHERE owner_hash = $1 AND id = $2
         ), position AS (
           SELECT pages, page_count, greatest(1, least($3::int, page_count)) AS page FROM upload
         )
         SELECT page_count, page, coalesce((
           SELECT jsonb_agg(position.pages -> i ORDER BY i)
           FROM generate_series(page - 1, least(page - 2 + $4::int, page_count - 1)) AS indices(i)
         ), '[]'::jsonb) AS pages FROM position`,
        [hashOwner(owner), id, requestedPage, limit]
      );
      const row = result.rows[0];
      return row ? { bookId: id, pageCount: row.page_count, page: row.page, pages: row.pages } : undefined;
    },
    async getPageByPdfNumber(owner, id, pdfPage) {
      const result = await pool.query<{ page_count: number; matched: SourcePassage | null }>(
        `SELECT
           jsonb_array_length(pages) AS page_count,
           (SELECT elem
            FROM jsonb_array_elements(pages) AS elem
            WHERE (elem->>'page')::int = $3
            LIMIT 1) AS matched
         FROM public.book_tale_uploads
         WHERE owner_hash = $1 AND id = $2`,
        [hashOwner(owner), id, pdfPage]
      );
      const row = result.rows[0];
      if (!row) return undefined;
      return {
        bookId: id,
        pageCount: row.page_count,
        page: pdfPage,
        pages: row.matched ? [row.matched] : [],
      };
    },
    async getCover(owner, id) {
      const ownerHash = hashOwner(owner);
      const result = await pool.query(
        `SELECT cover_mime, cover_data FROM public.book_tale_uploads
         WHERE owner_hash = $1 AND id = $2`,
        [ownerHash, id]
      );
      if (!result.rows.length || !result.rows[0].cover_data || !result.rows[0].cover_mime) {
        return undefined;
      }
      return {
        mime: String(result.rows[0].cover_mime),
        data: Buffer.from(result.rows[0].cover_data as Uint8Array),
      };
    },
    async getPdf(owner, id) {
      const ownerHash = hashOwner(owner);
      const result = await pool.query(
        `SELECT pdf_data FROM public.book_tale_upload_files
         WHERE owner_hash = $1 AND id = $2`,
        [ownerHash, id]
      );
      if (!result.rows.length || !result.rows[0].pdf_data) {
        return undefined;
      }
      return Buffer.from(result.rows[0].pdf_data as Uint8Array);
    },
    async updateBookMeta(owner, id, patch) {
      const ownerHash = hashOwner(owner);
      const result = await pool.query(
        `UPDATE public.book_tale_uploads
         SET book = book || $3::jsonb
         WHERE owner_hash = $1 AND id = $2
         RETURNING book`,
        [ownerHash, id, stripNullBytesJson(patch)]
      );
      return result.rows[0]?.book as Book | undefined;
    },
    async save(owner, record, cover, pdf) {
      const ownerHash = hashOwner(owner);
      const write = async (queryable: Pick<pg.Pool, "query">) => {
        await queryable.query(
          `INSERT INTO public.book_tale_uploads (owner_hash, id, created_at, book, pages, cover_mime, cover_data)
           VALUES ($1, $2, $3::timestamptz, $4::jsonb, $5::jsonb, $6, $7)
           ON CONFLICT (owner_hash, id) DO UPDATE
           SET book = EXCLUDED.book,
               pages = EXCLUDED.pages,
               cover_mime = EXCLUDED.cover_mime,
               cover_data = EXCLUDED.cover_data`,
          [
            ownerHash,
            record.book.id,
            record.book.createdAt || new Date().toISOString(),
            stripNullBytesJson(record.book),
            stripNullBytesJson(record.pages),
            cover?.mime ?? null,
            cover ? Buffer.from(cover.data) : null,
          ]
        );
        if (pdf && pdf.byteLength > 0) {
          await queryable.query(
            `INSERT INTO public.book_tale_upload_files (owner_hash, id, mime, byte_size, pdf_data)
             VALUES ($1, $2, 'application/pdf', $3, $4)
             ON CONFLICT (owner_hash, id) DO UPDATE
             SET byte_size = EXCLUDED.byte_size,
                 pdf_data = EXCLUDED.pdf_data`,
            [ownerHash, record.book.id, pdf.byteLength, Buffer.from(pdf)]
          );
        }
      };

      if (typeof pool.connect === "function") {
        await runWithTransaction(pool, (client) => write(client));
      } else {
        await write(pool);
      }
    },
    async remove(owner, id) {
      const ownerHash = hashOwner(owner);
      const result = await pool.query(
        `DELETE FROM public.book_tale_uploads
         WHERE owner_hash = $1 AND id = $2`,
        [ownerHash, id]
      );
      return (result.rowCount ?? 0) > 0;
    },
  };
}
