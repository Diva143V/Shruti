import { createHash } from "node:crypto";
import type pg from "pg";
import type { Book, BookPagesResponse, SourcePassage } from "@book-tale/shared";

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

export interface UploadStore {
  list(owner: string): Promise<Book[]>;
  get(owner: string, id: string): Promise<StoredUploadRecord | undefined>;
  getPages?(owner: string, id: string, requestedPage: number, limit: number): Promise<BookPagesResponse | undefined>;
  getCover(owner: string, id: string): Promise<{ data: Buffer; mime: string } | undefined>;
  save(
    owner: string,
    record: StoredUploadRecord,
    cover: { data: Uint8Array; mime: string } | null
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
    async save(owner, record, cover) {
      const ownerHash = hashOwner(owner);
      await pool.query(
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
