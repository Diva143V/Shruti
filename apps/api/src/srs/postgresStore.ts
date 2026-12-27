import { and, asc, eq, lte } from "drizzle-orm";
import { drizzle } from "drizzle-orm/node-postgres";
import type pg from "pg";
import { flashcards } from "../db/schema.js";
import { hashOwner, lockDownPublicTable } from "../dbUtils.js";
import type { FlashcardRecord, FlashcardStore } from "./service.js";

type FlashcardRow = typeof flashcards.$inferSelect;

function rowToRecord(row: FlashcardRow): FlashcardRecord {
  return {
    id: row.id,
    bookId: row.bookId,
    front: row.front,
    back: row.back,
    ...(row.sourcePage !== null && row.sourcePage !== undefined
      ? { sourcePage: row.sourcePage }
      : {}),
    dueAt: row.dueAt.toISOString(),
    stability: row.stability,
    difficulty: row.difficulty,
    scheduledDays: row.scheduledDays,
    learningSteps: row.learningSteps,
    reps: row.reps,
    lapses: row.lapses,
    state: row.state,
    ...(row.lastReviewedAt ? { lastReviewedAt: row.lastReviewedAt.toISOString() } : {}),
    createdAt: row.createdAt.toISOString(),
  };
}

export async function createPostgresFlashcardStore(pool: pg.Pool): Promise<FlashcardStore> {
  await pool.query(`
    CREATE TABLE IF NOT EXISTS public.book_tale_flashcards (
      owner_hash text NOT NULL,
      id text NOT NULL,
      book_id text NOT NULL,
      front text NOT NULL,
      back text NOT NULL,
      source_page integer,
      due_at timestamptz NOT NULL DEFAULT now(),
      stability double precision NOT NULL DEFAULT 1.0,
      difficulty double precision NOT NULL DEFAULT 5.0,
      scheduled_days integer NOT NULL DEFAULT 0,
      learning_steps integer NOT NULL DEFAULT 0,
      reps integer NOT NULL DEFAULT 0,
      lapses integer NOT NULL DEFAULT 0,
      state integer NOT NULL DEFAULT 0,
      last_reviewed_at timestamptz,
      created_at timestamptz NOT NULL DEFAULT now(),
      PRIMARY KEY (owner_hash, id)
    )
  `);
  await pool.query(`
    ALTER TABLE public.book_tale_flashcards
      ADD COLUMN IF NOT EXISTS scheduled_days integer NOT NULL DEFAULT 0,
      ADD COLUMN IF NOT EXISTS learning_steps integer NOT NULL DEFAULT 0,
      ADD COLUMN IF NOT EXISTS state integer NOT NULL DEFAULT 0
  `);
  await pool.query(`
    CREATE INDEX IF NOT EXISTS idx_flashcards_owner_due
      ON public.book_tale_flashcards (owner_hash, due_at ASC)
  `);
  await lockDownPublicTable(pool, "public.book_tale_flashcards");

  const db = drizzle(pool);

  return {
    persistent: true,
    async list(owner, options = {}) {
      const ownerHash = hashOwner(owner);
      const conditions = [eq(flashcards.ownerHash, ownerHash)];
      if (options.bookId) {
        conditions.push(eq(flashcards.bookId, options.bookId));
      }
      if (options.dueOnly) {
        conditions.push(lte(flashcards.dueAt, options.now ?? new Date()));
      }
      const rows = await db
        .select()
        .from(flashcards)
        .where(and(...conditions))
        .orderBy(asc(flashcards.dueAt));
      return rows.map(rowToRecord);
    },
    async get(owner, id) {
      const ownerHash = hashOwner(owner);
      const rows = await db
        .select()
        .from(flashcards)
        .where(and(eq(flashcards.ownerHash, ownerHash), eq(flashcards.id, id)))
        .limit(1);
      return rows[0] ? rowToRecord(rows[0]) : null;
    },
    async save(owner, card) {
      const ownerHash = hashOwner(owner);
      const values = {
        ownerHash,
        id: card.id,
        bookId: card.bookId,
        front: card.front,
        back: card.back,
        sourcePage: card.sourcePage ?? null,
        dueAt: new Date(card.dueAt),
        stability: card.stability,
        difficulty: card.difficulty,
        scheduledDays: card.scheduledDays,
        learningSteps: card.learningSteps,
        reps: card.reps,
        lapses: card.lapses,
        state: card.state,
        lastReviewedAt: card.lastReviewedAt ? new Date(card.lastReviewedAt) : null,
        createdAt: new Date(card.createdAt),
      };
      const [saved] = await db
        .insert(flashcards)
        .values(values)
        .onConflictDoUpdate({
          target: [flashcards.ownerHash, flashcards.id],
          set: {
            bookId: values.bookId,
            front: values.front,
            back: values.back,
            sourcePage: values.sourcePage,
            dueAt: values.dueAt,
            stability: values.stability,
            difficulty: values.difficulty,
            scheduledDays: values.scheduledDays,
            learningSteps: values.learningSteps,
            reps: values.reps,
            lapses: values.lapses,
            state: values.state,
            lastReviewedAt: values.lastReviewedAt,
          },
        })
        .returning();
      return saved ? rowToRecord(saved) : card;
    },
    async remove(owner, id) {
      const ownerHash = hashOwner(owner);
      const deleted = await db
        .delete(flashcards)
        .where(and(eq(flashcards.ownerHash, ownerHash), eq(flashcards.id, id)))
        .returning({ id: flashcards.id });
      return deleted.length > 0;
    },
    async clearOwner(owner) {
      const ownerHash = hashOwner(owner);
      await db.delete(flashcards).where(eq(flashcards.ownerHash, ownerHash));
    },
  };
}
