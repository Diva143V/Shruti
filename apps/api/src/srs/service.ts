import { randomUUID } from "node:crypto";
import { type Card, createEmptyCard, fsrs, type Grade, Rating, type State } from "ts-fsrs";

export interface FlashcardRecord {
  id: string;
  bookId: string;
  front: string;
  back: string;
  sourcePage?: number;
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

export type FlashcardRatingInput = 1 | 2 | 3 | 4;

export interface FlashcardStore {
  readonly persistent: boolean;
  list(
    owner: string,
    options?: { bookId?: string; dueOnly?: boolean; now?: Date }
  ): Promise<FlashcardRecord[]>;
  get(owner: string, id: string): Promise<FlashcardRecord | null>;
  save(owner: string, card: FlashcardRecord): Promise<FlashcardRecord>;
  remove(owner: string, id: string): Promise<boolean>;
  clearOwner(owner: string): Promise<void>;
}

export function createInMemoryFlashcardStore(): FlashcardStore {
  const byOwner = new Map<string, Map<string, FlashcardRecord>>();

  const getMap = (owner: string) => {
    let map = byOwner.get(owner);
    if (!map) {
      map = new Map();
      byOwner.set(owner, map);
    }
    return map;
  };

  return {
    persistent: false,
    async list(owner, options = {}) {
      const nowMs = (options.now ?? new Date()).getTime();
      const items = [...getMap(owner).values()].filter((card) => {
        if (options.bookId && card.bookId !== options.bookId) return false;
        if (options.dueOnly && new Date(card.dueAt).getTime() > nowMs) return false;
        return true;
      });
      items.sort((a, b) => new Date(a.dueAt).getTime() - new Date(b.dueAt).getTime());
      return items;
    },
    async get(owner, id) {
      return getMap(owner).get(id) ?? null;
    },
    async save(owner, card) {
      getMap(owner).set(card.id, card);
      return card;
    },
    async remove(owner, id) {
      return getMap(owner).delete(id);
    },
    async clearOwner(owner) {
      byOwner.delete(owner);
    },
  };
}

function toFsrsCard(record: FlashcardRecord): Card {
  return {
    due: new Date(record.dueAt),
    stability: record.stability,
    difficulty: record.difficulty,
    scheduled_days: record.scheduledDays,
    learning_steps: record.learningSteps,
    reps: record.reps,
    lapses: record.lapses,
    state: record.state as State,
    last_review: record.lastReviewedAt ? new Date(record.lastReviewedAt) : undefined,
  };
}

function toGrade(rating: FlashcardRatingInput): Grade {
  switch (rating) {
    case 1:
      return Rating.Again;
    case 2:
      return Rating.Hard;
    case 3:
      return Rating.Good;
    case 4:
      return Rating.Easy;
  }
}

export function createFlashcardService(store: FlashcardStore = createInMemoryFlashcardStore()) {
  const scheduler = fsrs();

  return {
    persistent: store.persistent,
    async list(owner: string, options?: { bookId?: string; dueOnly?: boolean; now?: Date }) {
      return store.list(owner, options);
    },
    async create(
      owner: string,
      input: { bookId: string; front: string; back: string; sourcePage?: number; now?: Date }
    ): Promise<FlashcardRecord> {
      const now = input.now ?? new Date();
      const empty = createEmptyCard(now);
      const record: FlashcardRecord = {
        id: randomUUID(),
        bookId: input.bookId.trim(),
        front: input.front.trim(),
        back: input.back.trim(),
        sourcePage: input.sourcePage,
        dueAt: empty.due.toISOString(),
        stability: empty.stability,
        difficulty: empty.difficulty,
        scheduledDays: empty.scheduled_days,
        learningSteps: empty.learning_steps,
        reps: empty.reps,
        lapses: empty.lapses,
        state: empty.state,
        createdAt: now.toISOString(),
      };
      return store.save(owner, record);
    },
    async review(
      owner: string,
      id: string,
      rating: FlashcardRatingInput,
      now = new Date()
    ): Promise<FlashcardRecord | null> {
      const existing = await store.get(owner, id);
      if (!existing) return null;
      const result = scheduler.next(toFsrsCard(existing), now, toGrade(rating));
      const next = result.card;
      const updated: FlashcardRecord = {
        ...existing,
        dueAt: next.due.toISOString(),
        stability: next.stability,
        difficulty: next.difficulty,
        scheduledDays: next.scheduled_days,
        learningSteps: next.learning_steps,
        reps: next.reps,
        lapses: next.lapses,
        state: next.state,
        lastReviewedAt: now.toISOString(),
      };
      return store.save(owner, updated);
    },
    async remove(owner: string, id: string): Promise<boolean> {
      return store.remove(owner, id);
    },
    async clearOwner(owner: string): Promise<void> {
      return store.clearOwner(owner);
    },
  };
}

export type FlashcardService = ReturnType<typeof createFlashcardService>;
