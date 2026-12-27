import type { Book } from "@book-tale/shared";
import Dexie, { type Table } from "dexie";

export interface OfflineBookRecord {
  id: string;
  ownerScope: string;
  title: string;
  author: string;
  genre: string;
  book: Book;
  cachedAt: string;
}

export interface OfflineFlashcardRecord {
  id: string;
  ownerScope: string;
  bookId: string;
  front: string;
  back: string;
  dueAt: string;
  stability: number;
  difficulty: number;
  scheduledDays: number;
  learningSteps: number;
  reps: number;
  lapses: number;
  state: number;
  lastReviewedAt?: string;
  createdAt: string;
}

export interface OfflineSyncQueueRecord {
  id?: number;
  ownerScope: string;
  kind: "progress" | "flashcard" | "journal";
  payload: Record<string, unknown>;
  createdAt: string;
}

export class ShrutiOfflineDb extends Dexie {
  books!: Table<OfflineBookRecord, string>;
  flashcards!: Table<OfflineFlashcardRecord, string>;
  syncQueue!: Table<OfflineSyncQueueRecord, number>;

  constructor(dbName = "shruti-offline-v2") {
    super(dbName);
    this.version(1).stores({
      books: "id, genre, cachedAt",
      flashcards: "id, ownerScope, bookId, dueAt",
      syncQueue: "++id, ownerScope, kind, createdAt",
    });
    this.version(2)
      .stores({
        books: "id, ownerScope, genre, cachedAt",
        flashcards: "id, ownerScope, bookId, dueAt",
        syncQueue: "++id, ownerScope, kind, createdAt",
      })
      .upgrade(async (tx) => {
        await tx.table("books").clear();
      });
  }
}

let singletonDb: ShrutiOfflineDb | undefined;

export function getOfflineDb(): ShrutiOfflineDb {
  if (!singletonDb) {
    singletonDb = new ShrutiOfflineDb();
  }
  return singletonDb;
}

export async function cacheBooksOffline(books: readonly Book[], ownerScope = "anon"): Promise<void> {
  if (typeof indexedDB === "undefined") return;
  const db = getOfflineDb();
  const cachedAt = new Date().toISOString();
  await db.transaction("rw", db.books, async () => {
    await db.books.where("ownerScope").equals(ownerScope).delete();
    if (books.length === 0) return;
    await db.books.bulkPut(
      books.map((book) => ({
        id: `${ownerScope}:${book.id}`,
        ownerScope,
        title: book.title,
        author: book.author,
        genre: book.genre,
        book,
        cachedAt,
      }))
    );
  });
}

export async function clearOfflineUserData(ownerScope: string): Promise<void> {
  if (typeof indexedDB === "undefined") return;
  const db = getOfflineDb();
  await db.transaction("rw", db.books, db.flashcards, db.syncQueue, async () => {
    await db.books.where("ownerScope").equals(ownerScope).delete();
    await db.flashcards.where("ownerScope").equals(ownerScope).delete();
    await db.syncQueue.where("ownerScope").equals(ownerScope).delete();
  });
}
