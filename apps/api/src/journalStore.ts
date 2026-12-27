import type pg from "pg";
import type { JournalEntry } from "@book-tale/shared";
import { runWithTransaction } from "./db.js";
import { hashOwner, lockDownPublicTable, stripNullBytesJson } from "./dbUtils.js";

const MAX_JOURNAL_PER_OWNER = 50;

export interface JournalStore {
  readonly persistent: boolean;
  list(owner: string): Promise<JournalEntry[]>;
  upsert(owner: string, entry: JournalEntry): Promise<JournalEntry>;
  updateNote(owner: string, id: string, recapNote?: string): Promise<JournalEntry | undefined>;
  remove(owner: string, id: string): Promise<boolean>;
}

export function createNoopJournalStore(): JournalStore {
  return {
    persistent: false,
    async list() { return []; },
    async upsert(_owner, entry) { return entry; },
    async updateNote() { return undefined; },
    async remove() { return false; },
  };
}

export async function createPostgresJournalStore(pool: pg.Pool): Promise<JournalStore> {
  await pool.query(`
    CREATE TABLE IF NOT EXISTS public.book_tale_journal_entries (
      owner_hash text NOT NULL,
      id text NOT NULL,
      book_id text NOT NULL,
      saved_at timestamptz NOT NULL DEFAULT now(),
      data jsonb NOT NULL,
      PRIMARY KEY (owner_hash, id)
    )
  `);
  await pool.query(`
    CREATE INDEX IF NOT EXISTS book_tale_journal_owner_saved_idx
      ON public.book_tale_journal_entries (owner_hash, saved_at DESC)
  `);
  await lockDownPublicTable(pool, "public.book_tale_journal_entries");

  return {
    persistent: true,
    async list(owner) {
      const ownerHash = hashOwner(owner);
      const result = await pool.query(
        `SELECT data FROM public.book_tale_journal_entries
         WHERE owner_hash = $1
         ORDER BY saved_at DESC
         LIMIT $2`,
        [ownerHash, MAX_JOURNAL_PER_OWNER]
      );
      return result.rows.map((row) => row.data as JournalEntry);
    },
    async upsert(owner, entry) {
      const ownerHash = hashOwner(owner);
      await runWithTransaction(pool, async (client) => {
        await client.query(
          `INSERT INTO public.book_tale_journal_entries (owner_hash, id, book_id, saved_at, data)
           VALUES ($1, $2, $3, $4::timestamptz, $5::jsonb)
           ON CONFLICT (owner_hash, id) DO UPDATE
           SET book_id = EXCLUDED.book_id,
               saved_at = EXCLUDED.saved_at,
               data = EXCLUDED.data`,
          [ownerHash, entry.id, entry.bookId, entry.savedAt, stripNullBytesJson(entry)]
        );
        // Trim older rows beyond MAX_JOURNAL_PER_OWNER to stay lean on free-tier storage.
        await client.query(
          `DELETE FROM public.book_tale_journal_entries
           WHERE owner_hash = $1
             AND id NOT IN (
               SELECT id FROM public.book_tale_journal_entries
               WHERE owner_hash = $1
               ORDER BY saved_at DESC
               LIMIT $2
             )`,
          [ownerHash, MAX_JOURNAL_PER_OWNER]
        );
      });
      return entry;
    },
    async updateNote(owner, id, recapNote) {
      const ownerHash = hashOwner(owner);
      const cleaned = recapNote?.trim() || undefined;
      return runWithTransaction(pool, async (client) => {
        const existing = await client.query(
          `SELECT data FROM public.book_tale_journal_entries
           WHERE owner_hash = $1 AND id = $2
           FOR UPDATE`,
          [ownerHash, id]
        );
        if (!existing.rows.length) return undefined;
        const current = existing.rows[0].data as JournalEntry;
        const updated: JournalEntry = { ...current, updatedAt: new Date().toISOString() };
        if (cleaned) updated.recapNote = cleaned;
        else delete updated.recapNote;
        await client.query(
          `UPDATE public.book_tale_journal_entries
           SET data = $3::jsonb
           WHERE owner_hash = $1 AND id = $2`,
          [ownerHash, id, stripNullBytesJson(updated)]
        );
        return updated;
      });
    },
    async remove(owner, id) {
      const ownerHash = hashOwner(owner);
      const result = await pool.query(
        `DELETE FROM public.book_tale_journal_entries
         WHERE owner_hash = $1 AND id = $2`,
        [ownerHash, id]
      );
      return (result.rowCount ?? 0) > 0;
    },
  };
}
