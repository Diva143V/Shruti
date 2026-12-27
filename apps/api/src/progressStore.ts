import type pg from "pg";
import type { ReadingProgress } from "@book-tale/shared";
import { hashOwner, lockDownPublicTable } from "./dbUtils.js";

export interface ProgressStore {
  readonly persistent: boolean;
  get(owner: string, bookId: string): Promise<ReadingProgress | null>;
  list?(owner: string): Promise<ReadingProgress[]>;
  save(
    owner: string,
    bookId: string,
    input: { currentPage: number; totalPages: number; completed: boolean }
  ): Promise<ReadingProgress>;
  clearOwner?(owner: string): Promise<number>;
}

export function createNoopProgressStore(): ProgressStore {
  return {
    persistent: false,
    async get() {
      return null;
    },
    async list() {
      return [];
    },
    async save(_owner, bookId, input) {
      return {
        bookId,
        currentPage: input.currentPage,
        totalPages: input.totalPages,
        completed: input.completed,
        updatedAt: new Date().toISOString(),
      };
    },
    async clearOwner() {
      return 0;
    },
  };
}

export async function createPostgresProgressStore(pool: pg.Pool): Promise<ProgressStore> {
  await pool.query(`
    CREATE TABLE IF NOT EXISTS public.book_tale_reading_progress (
      owner_hash text NOT NULL,
      book_id text NOT NULL,
      current_page integer NOT NULL CHECK (current_page >= 1),
      total_pages integer NOT NULL CHECK (total_pages >= 1),
      completed boolean NOT NULL DEFAULT false,
      updated_at timestamptz NOT NULL DEFAULT now(),
      PRIMARY KEY (owner_hash, book_id)
    )
  `);
  await pool.query(`
    CREATE INDEX IF NOT EXISTS idx_book_tale_reading_progress_owner_updated
      ON public.book_tale_reading_progress (owner_hash, updated_at DESC)
  `);
  await lockDownPublicTable(pool, "public.book_tale_reading_progress");

  return {
    persistent: true,
    async get(owner, bookId) {
      const ownerHash = hashOwner(owner);
      const result = await pool.query(
        `SELECT book_id, current_page, total_pages, completed, updated_at
         FROM public.book_tale_reading_progress
         WHERE owner_hash = $1 AND book_id = $2`,
        [ownerHash, bookId]
      );
      if (!result.rows.length) return null;
      const row = result.rows[0];
      return {
        bookId: String(row.book_id),
        currentPage: Number(row.current_page),
        totalPages: Number(row.total_pages),
        completed: Boolean(row.completed),
        updatedAt: new Date(row.updated_at as string | Date).toISOString(),
      };
    },
    async list(owner) {
      const ownerHash = hashOwner(owner);
      const result = await pool.query(
        `SELECT book_id, current_page, total_pages, completed, updated_at
         FROM public.book_tale_reading_progress
         WHERE owner_hash = $1
         ORDER BY updated_at DESC`,
        [ownerHash]
      );
      return result.rows.map((row) => ({
        bookId: String(row.book_id),
        currentPage: Number(row.current_page),
        totalPages: Number(row.total_pages),
        completed: Boolean(row.completed),
        updatedAt: new Date(row.updated_at as string | Date).toISOString(),
      }));
    },
    async save(owner, bookId, input) {
      const ownerHash = hashOwner(owner);
      const result = await pool.query(
        `INSERT INTO public.book_tale_reading_progress
           (owner_hash, book_id, current_page, total_pages, completed, updated_at)
         VALUES ($1, $2, $3, $4, $5, now())
         ON CONFLICT (owner_hash, book_id) DO UPDATE SET
           current_page = EXCLUDED.current_page,
           total_pages = EXCLUDED.total_pages,
           completed = EXCLUDED.completed,
           updated_at = now()
         RETURNING book_id, current_page, total_pages, completed, updated_at`,
        [ownerHash, bookId, input.currentPage, input.totalPages, input.completed]
      );
      const row = result.rows[0];
      return {
        bookId: String(row.book_id),
        currentPage: Number(row.current_page),
        totalPages: Number(row.total_pages),
        completed: Boolean(row.completed),
        updatedAt: new Date(row.updated_at as string | Date).toISOString(),
      };
    },
    async clearOwner(owner) {
      const ownerHash = hashOwner(owner);
      const result = await pool.query(
        `DELETE FROM public.book_tale_reading_progress WHERE owner_hash = $1`,
        [ownerHash]
      );
      return result.rowCount ?? 0;
    },
  };
}
