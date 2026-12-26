import { createHash } from "node:crypto";
import type pg from "pg";
import type { AuthUser } from "@book-tale/shared";
import { runWithTransaction } from "./db.js";

function hashOwner(owner: string): string {
  return createHash("sha256").update(owner.trim()).digest("hex");
}

export interface ProfileRecord extends AuthUser {
  createdAt?: string;
}

export interface ProfileStore {
  getByUserId(userId: string): Promise<AuthUser | null>;
  getProfile?(userId: string): Promise<ProfileRecord | null>;
  getByUsername(username: string): Promise<AuthUser | null>;
  create(userId: string, username: string): Promise<AuthUser>;
  updateUsername?(userId: string, newUsername: string): Promise<AuthUser>;
  remove(userId: string): Promise<void>;
  claimAnonymousData?(anonymousOwner: string, userId: string): Promise<{
    uploadsMoved: number;
    journalMoved: number;
    progressMoved: number;
  }>;
}

export function createMemoryProfileStore(): ProfileStore {
  const byId = new Map<string, ProfileRecord>();
  const byName = new Map<string, string>();
  return {
    async getByUserId(userId) {
      const rec = byId.get(userId);
      return rec ? { id: rec.id, username: rec.username } : null;
    },
    async getProfile(userId) {
      return byId.get(userId) ?? null;
    },
    async getByUsername(username) {
      const id = byName.get(username.toLowerCase());
      const rec = id ? byId.get(id) : undefined;
      return rec ? { id: rec.id, username: rec.username } : null;
    },
    async create(userId, username) {
      const norm = username.toLowerCase();
      if (byName.has(norm)) {
        const err = new Error("Username already taken.") as Error & { code?: string };
        err.code = "23505";
        throw err;
      }
      const user: ProfileRecord = { id: userId, username: norm, createdAt: new Date().toISOString() };
      byId.set(userId, user);
      byName.set(norm, userId);
      return { id: user.id, username: user.username };
    },
    async updateUsername(userId, newUsername) {
      const norm = newUsername.toLowerCase();
      const existing = byId.get(userId);
      if (!existing) throw new Error("Profile not found.");
      const ownerOfNew = byName.get(norm);
      if (ownerOfNew && ownerOfNew !== userId) {
        const err = new Error("Username already taken.") as Error & { code?: string };
        err.code = "23505";
        throw err;
      }
      byName.delete(existing.username.toLowerCase());
      const updated: ProfileRecord = { ...existing, username: norm };
      byId.set(userId, updated);
      byName.set(norm, userId);
      return { id: updated.id, username: updated.username };
    },
    async remove(userId) {
      const existing = byId.get(userId);
      if (existing) byName.delete(existing.username.toLowerCase());
      byId.delete(userId);
    },
    async claimAnonymousData() {
      return { uploadsMoved: 0, journalMoved: 0, progressMoved: 0 };
    },
  };
}

export async function createPostgresProfileStore(pool: pg.Pool): Promise<ProfileStore> {
  await pool.query(`
    CREATE TABLE IF NOT EXISTS public.book_tale_profiles (
      user_id uuid PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
      username text NOT NULL UNIQUE
        CHECK (username ~ '^[a-z0-9][a-z0-9._-]{2,31}$'),
      created_at timestamptz NOT NULL DEFAULT now()
    )
  `);
  await pool.query(`
    CREATE INDEX IF NOT EXISTS idx_book_tale_profiles_username_lower
      ON public.book_tale_profiles (lower(username))
  `);
  await pool.query(`ALTER TABLE public.book_tale_profiles ENABLE ROW LEVEL SECURITY`);
  await pool.query(`REVOKE ALL ON public.book_tale_profiles FROM PUBLIC`);
  await pool.query(`
    DO $$
    BEGIN
      IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'anon') THEN
        REVOKE ALL ON public.book_tale_profiles FROM anon;
      END IF;
      IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'authenticated') THEN
        REVOKE ALL ON public.book_tale_profiles FROM authenticated;
      END IF;
    END
    $$;
  `);

  return {
    async getByUserId(userId) {
      const result = await pool.query<{ user_id: string; username: string }>(
        `SELECT user_id, username FROM public.book_tale_profiles WHERE user_id = $1`,
        [userId]
      );
      const row = result.rows[0];
      return row ? { id: String(row.user_id), username: String(row.username) } : null;
    },
    async getProfile(userId) {
      const result = await pool.query<{ user_id: string; username: string; created_at: string | Date }>(
        `SELECT user_id, username, created_at FROM public.book_tale_profiles WHERE user_id = $1`,
        [userId]
      );
      const row = result.rows[0];
      return row
        ? {
            id: String(row.user_id),
            username: String(row.username),
            createdAt: new Date(row.created_at).toISOString(),
          }
        : null;
    },
    async getByUsername(username) {
      const result = await pool.query<{ user_id: string; username: string }>(
        `SELECT user_id, username FROM public.book_tale_profiles WHERE lower(username) = lower($1)`,
        [username.trim()]
      );
      const row = result.rows[0];
      return row ? { id: String(row.user_id), username: String(row.username) } : null;
    },
    async create(userId, username) {
      const norm = username.trim().toLowerCase();
      const result = await pool.query<{ user_id: string; username: string }>(
        `INSERT INTO public.book_tale_profiles (user_id, username)
         VALUES ($1, $2)
         RETURNING user_id, username`,
        [userId, norm]
      );
      const row = result.rows[0];
      return { id: String(row.user_id), username: String(row.username) };
    },
    async updateUsername(userId, newUsername) {
      const norm = newUsername.trim().toLowerCase();
      const result = await pool.query<{ user_id: string; username: string }>(
        `UPDATE public.book_tale_profiles
         SET username = $2
         WHERE user_id = $1
         RETURNING user_id, username`,
        [userId, norm]
      );
      const row = result.rows[0];
      if (!row) throw new Error("Profile not found.");
      return { id: String(row.user_id), username: String(row.username) };
    },
    async remove(userId) {
      await pool.query(`DELETE FROM public.book_tale_profiles WHERE user_id = $1`, [userId]);
    },
    async claimAnonymousData(anonymousOwner, userId) {
      const fromHash = hashOwner(anonymousOwner);
      const toHash = hashOwner(userId);
      if (fromHash === toHash) {
        return { uploadsMoved: 0, journalMoved: 0, progressMoved: 0 };
      }

      const run = async (queryable: Pick<pg.Pool, "query">) => {
        // Move uploads first (FK ON DELETE CASCADE targets book_tale_uploads).
        // Copy files alongside non-conflicting uploads so binary PDFs stay linked.
        const uploads = await queryable.query<{ id: string }>(
          `INSERT INTO public.book_tale_uploads
             (owner_hash, id, created_at, book, pages, cover_mime, cover_data)
           SELECT $2, id, created_at, book, pages, cover_mime, cover_data
           FROM public.book_tale_uploads
           WHERE owner_hash = $1
           ON CONFLICT (owner_hash, id) DO NOTHING
           RETURNING id`,
          [fromHash, toHash]
        );

        await queryable.query(
          `INSERT INTO public.book_tale_upload_files
             (owner_hash, id, mime, byte_size, pdf_data, created_at)
           SELECT $2, id, mime, byte_size, pdf_data, created_at
           FROM public.book_tale_upload_files
           WHERE owner_hash = $1
           ON CONFLICT (owner_hash, id) DO NOTHING`,
          [fromHash, toHash]
        );

        await queryable.query(
          `DELETE FROM public.book_tale_uploads AS src
           WHERE src.owner_hash = $1
             AND EXISTS (
               SELECT 1 FROM public.book_tale_uploads AS dst
               WHERE dst.owner_hash = $2 AND dst.id = src.id
             )`,
          [fromHash, toHash]
        );

        const journal = await queryable.query(
          `INSERT INTO public.book_tale_journal_entries
             (owner_hash, id, book_id, saved_at, data)
           SELECT $2, id, book_id, saved_at, data
           FROM public.book_tale_journal_entries
           WHERE owner_hash = $1
           ON CONFLICT (owner_hash, id) DO NOTHING`,
          [fromHash, toHash]
        );
        await queryable.query(
          `DELETE FROM public.book_tale_journal_entries AS src
           WHERE src.owner_hash = $1
             AND EXISTS (
               SELECT 1 FROM public.book_tale_journal_entries AS dst
               WHERE dst.owner_hash = $2 AND dst.id = src.id
             )`,
          [fromHash, toHash]
        );

        const progress = await queryable.query(
          `INSERT INTO public.book_tale_reading_progress
             (owner_hash, book_id, current_page, total_pages, completed, updated_at)
           SELECT $2, book_id, current_page, total_pages, completed, updated_at
           FROM public.book_tale_reading_progress
           WHERE owner_hash = $1
           ON CONFLICT (owner_hash, book_id) DO NOTHING`,
          [fromHash, toHash]
        );
        await queryable.query(
          `DELETE FROM public.book_tale_reading_progress AS src
           WHERE src.owner_hash = $1
             AND EXISTS (
               SELECT 1 FROM public.book_tale_reading_progress AS dst
               WHERE dst.owner_hash = $2 AND dst.book_id = src.book_id
             )`,
          [fromHash, toHash]
        );

        return {
          uploadsMoved: uploads.rowCount ?? 0,
          journalMoved: journal.rowCount ?? 0,
          progressMoved: progress.rowCount ?? 0,
        };
      };

      if (typeof pool.connect === "function") {
        return runWithTransaction(pool, (client) => run(client));
      }
      return run(pool);
    },
  };
}
