import type { Book } from "@book-tale/shared";
import { Download, Layers, Plus, RotateCw, Trash2 } from "lucide-react";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { type Card, createEmptyCard, fsrs, type Grade, Rating, type State } from "ts-fsrs";
import {
  ApiError,
  type ApiFlashcardRecord,
  createFlashcard,
  deleteFlashcard,
  listFlashcards,
  reviewFlashcard,
} from "../../api";
import { getOfflineDb, type OfflineFlashcardRecord } from "../../offline/db";

const RATING_BUTTONS: ReadonlyArray<{ rating: 1 | 2 | 3 | 4; label: string; grade: Grade }> = [
  { rating: 1, label: "Again", grade: Rating.Again },
  { rating: 2, label: "Hard", grade: Rating.Hard },
  { rating: 3, label: "Good", grade: Rating.Good },
  { rating: 4, label: "Easy", grade: Rating.Easy },
];

const scheduler = fsrs();

function sortByDue(items: readonly OfflineFlashcardRecord[]): OfflineFlashcardRecord[] {
  return [...items].sort((a, b) => new Date(a.dueAt).getTime() - new Date(b.dueAt).getTime());
}

function fromApiCard(card: ApiFlashcardRecord, ownerScope: string): OfflineFlashcardRecord {
  return {
    id: card.id,
    ownerScope,
    bookId: card.bookId,
    front: card.front,
    back: card.back,
    dueAt: card.dueAt,
    stability: card.stability,
    difficulty: card.difficulty,
    scheduledDays: card.scheduledDays,
    learningSteps: card.learningSteps,
    reps: card.reps,
    lapses: card.lapses,
    state: card.state,
    ...(card.lastReviewedAt ? { lastReviewedAt: card.lastReviewedAt } : {}),
    createdAt: card.createdAt,
  };
}

function readSeededFlag(seededKey: string): boolean {
  try {
    return window.localStorage.getItem(seededKey) === "1";
  } catch {
    return false;
  }
}

function writeSeededFlag(seededKey: string): void {
  try {
    window.localStorage.setItem(seededKey, "1");
  } catch {
    // ignore storage quota errors
  }
}

export function scheduleNextReview(
  card: OfflineFlashcardRecord,
  rating: 1 | 2 | 3 | 4,
  now = new Date()
): OfflineFlashcardRecord {
  const fsrsCard: Card = {
    due: new Date(card.dueAt),
    stability: card.stability,
    difficulty: card.difficulty,
    scheduled_days: card.scheduledDays,
    learning_steps: card.learningSteps,
    reps: card.reps,
    lapses: card.lapses,
    state: card.state as State,
    last_review: card.lastReviewedAt ? new Date(card.lastReviewedAt) : undefined,
  };
  const grade = RATING_BUTTONS.find((b) => b.rating === rating)?.grade ?? Rating.Good;
  const next = scheduler.next(fsrsCard, now, grade).card;
  return {
    ...card,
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
}

function makeStarterCards(books: readonly Book[], ownerScope: string): OfflineFlashcardRecord[] {
  const now = new Date();
  return books.slice(0, 3).map((book) => {
    const empty = createEmptyCard(now);
    return {
      id: `local-starter-${book.id}`,
      ownerScope,
      bookId: book.id,
      front: `What is the central thesis of "${book.title}" by ${book.author}?`,
      back: book.thesis,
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
  });
}

async function replaceSyncedInDexie(
  ownerScope: string,
  serverCards: readonly OfflineFlashcardRecord[]
): Promise<OfflineFlashcardRecord[]> {
  if (typeof indexedDB === "undefined") {
    return sortByDue(serverCards);
  }
  const db = getOfflineDb();
  const existing = await db.flashcards.where("ownerScope").equals(ownerScope).toArray();
  const serverIds = new Set(serverCards.map((c) => c.id));
  const pendingLocal = existing.filter((c) => c.id.startsWith("local-"));
  const staleIds = existing
    .filter((c) => !c.id.startsWith("local-") && !serverIds.has(c.id))
    .map((c) => c.id);
  await db.transaction("rw", db.flashcards, async () => {
    if (staleIds.length > 0) await db.flashcards.bulkDelete(staleIds);
    if (serverCards.length > 0) await db.flashcards.bulkPut(serverCards);
  });
  return sortByDue([...serverCards, ...pendingLocal]);
}

type SyncMode = "loading" | "synced" | "session" | "offline";

const activeSeedPromises = new Map<string, Promise<OfflineFlashcardRecord[]>>();

export function FlashcardsView({
  books,
  ownerScope = "anon",
}: {
  books: readonly Book[];
  ownerScope?: string;
}) {
  const [cards, setCards] = useState<OfflineFlashcardRecord[]>([]);
  const [syncMode, setSyncMode] = useState<SyncMode>("loading");
  const [revealed, setRevealed] = useState(false);
  const [front, setFront] = useState("");
  const [back, setBack] = useState("");
  const [bookId, setBookId] = useState(books[0]?.id ?? "");
  const [saving, setSaving] = useState(false);
  const [syncNotice, setSyncNotice] = useState("");
  const loadGenRef = useRef(0);

  const seededKey = `shruti_flashcards_seeded_v2:${ownerScope}`;

  const loadCards = useCallback(async () => {
    const gen = ++loadGenRef.current;
    let localCards: OfflineFlashcardRecord[] = [];
    if (typeof indexedDB !== "undefined") {
      try {
        const db = getOfflineDb();
        localCards = sortByDue(
          await db.flashcards.where("ownerScope").equals(ownerScope).toArray()
        );
        if (gen === loadGenRef.current && localCards.length > 0) {
          setCards(localCards);
        }
      } catch {
        // ignore Dexie read failures; remote fetch below still runs
      }
    }

    try {
      const remote = await listFlashcards();
      if (gen !== loadGenRef.current) return;
      let serverCards = remote.flashcards.map((c) => fromApiCard(c, ownerScope));

      if (serverCards.length === 0 && books.length > 0 && !readSeededFlag(seededKey)) {
        let seedPromise = activeSeedPromises.get(seededKey);
        if (!seedPromise) {
          seedPromise = (async () => {
            const starters = makeStarterCards(books, ownerScope);
            const createdStarters: OfflineFlashcardRecord[] = [];
            for (const starter of starters) {
              try {
                const res = await createFlashcard({
                  bookId: starter.bookId,
                  front: starter.front,
                  back: starter.back,
                });
                createdStarters.push(fromApiCard(res.flashcard, ownerScope));
              } catch {
                // Stop remote seeding if the server rejects or disconnects mid-seed.
                break;
              }
            }
            if (createdStarters.length > 0) {
              writeSeededFlag(seededKey);
            }
            return createdStarters;
          })();
          activeSeedPromises.set(seededKey, seedPromise);
        }
        const createdStarters = await seedPromise.finally(() => {
          if (activeSeedPromises.get(seededKey) === seedPromise) {
            activeSeedPromises.delete(seededKey);
          }
        });
        if (gen !== loadGenRef.current) return;
        if (createdStarters.length > 0) {
          serverCards = createdStarters;
        }
      }

      const merged = await replaceSyncedInDexie(ownerScope, serverCards).catch(() =>
        sortByDue(serverCards)
      );
      if (gen !== loadGenRef.current) return;
      setCards(merged);
      setSyncMode(remote.persistent ? "synced" : "session");
      setSyncNotice("");
    } catch {
      if (gen !== loadGenRef.current) return;
      setSyncMode("offline");
      if (localCards.length > 0) {
        setCards(localCards);
      } else if (books.length > 0 && !readSeededFlag(seededKey)) {
        const starters = makeStarterCards(books, ownerScope);
        if (typeof indexedDB !== "undefined") {
          await getOfflineDb()
            .flashcards.bulkPut(starters)
            .catch(() => {});
        }
        writeSeededFlag(seededKey);
        if (gen === loadGenRef.current) setCards(starters);
      } else {
        setCards([]);
      }
    }
  }, [books, ownerScope, seededKey]);

  useEffect(() => {
    void loadCards();
    return () => {
      loadGenRef.current += 1;
    };
  }, [loadCards]);

  useEffect(() => {
    if (!bookId && books[0]?.id) setBookId(books[0].id);
  }, [bookId, books]);

  const dueCards = useMemo(() => {
    const nowMs = Date.now();
    return cards.filter((c) => new Date(c.dueAt).getTime() <= nowMs);
  }, [cards]);

  const activeCard = dueCards[0];

  const handleReview = useCallback(
    async (rating: 1 | 2 | 3 | 4) => {
      if (!activeCard) return;
      const previous = activeCard;
      const optimistic = scheduleNextReview(activeCard, rating);
      setRevealed(false);
      setCards((prev) =>
        sortByDue(prev.map((item) => (item.id === optimistic.id ? optimistic : item)))
      );
      if (typeof indexedDB !== "undefined") {
        await getOfflineDb()
          .flashcards.put(optimistic)
          .catch(() => {});
      }
      if (activeCard.id.startsWith("local-")) return;
      try {
        const { flashcard } = await reviewFlashcard(activeCard.id, rating);
        const authoritative = fromApiCard(flashcard, ownerScope);
        setCards((prev) =>
          sortByDue(prev.map((item) => (item.id === authoritative.id ? authoritative : item)))
        );
        if (typeof indexedDB !== "undefined") {
          await getOfflineDb()
            .flashcards.put(authoritative)
            .catch(() => {});
        }
      } catch (error) {
        if (error instanceof ApiError && error.status >= 400 && error.status < 500) {
          setCards((prev) =>
            sortByDue(prev.map((item) => (item.id === previous.id ? previous : item)))
          );
          if (typeof indexedDB !== "undefined") {
            await getOfflineDb()
              .flashcards.put(previous)
              .catch(() => {});
          }
          setSyncNotice(error.message);
          return;
        }
        setSyncMode("offline");
        setSyncNotice(
          "Review saved on this device only; reconnect and reload to re-sync with the server."
        );
      }
    },
    [activeCard, ownerScope]
  );

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (document.querySelector('[role="dialog"]')) return;
      const target = event.target as HTMLElement | null;
      if (target && ["INPUT", "TEXTAREA", "SELECT"].includes(target.tagName)) return;
      if (!activeCard) return;
      if (event.key === " " && !revealed) {
        event.preventDefault();
        setRevealed(true);
      } else if (revealed && ["1", "2", "3", "4"].includes(event.key)) {
        event.preventDefault();
        void handleReview(Number(event.key) as 1 | 2 | 3 | 4);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [activeCard, handleReview, revealed]);

  const handleCreate = async (event: React.FormEvent) => {
    event.preventDefault();
    const trimmedFront = front.trim();
    const trimmedBack = back.trim();
    if (!trimmedFront || !trimmedBack || !bookId || saving) return;

    setSaving(true);
    setSyncNotice("");
    try {
      const { flashcard } = await createFlashcard({
        bookId,
        front: trimmedFront,
        back: trimmedBack,
      });
      const created = fromApiCard(flashcard, ownerScope);
      setCards((prev) => sortByDue([created, ...prev]));
      setFront("");
      setBack("");
      writeSeededFlag(seededKey);
      if (typeof indexedDB !== "undefined") {
        await getOfflineDb()
          .flashcards.put(created)
          .catch(() => {});
      }
    } catch (error) {
      if (error instanceof ApiError && error.status >= 400 && error.status < 500) {
        setSyncNotice(error.message);
        return;
      }
      const now = new Date();
      const empty = createEmptyCard(now);
      const created: OfflineFlashcardRecord = {
        id: `local-${crypto.randomUUID()}`,
        ownerScope,
        bookId,
        front: trimmedFront,
        back: trimmedBack,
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
      setCards((prev) => sortByDue([created, ...prev]));
      setFront("");
      setBack("");
      setSyncMode("offline");
      setSyncNotice(
        "Saved on this device only (offline). Recreate or sync when connected to include in Obsidian exports."
      );
      writeSeededFlag(seededKey);
      if (typeof indexedDB !== "undefined") {
        await getOfflineDb()
          .flashcards.put(created)
          .catch(() => {});
      }
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async (id: string) => {
    const previous = cards.find((item) => item.id === id);
    setCards((prev) => prev.filter((item) => item.id !== id));
    if (typeof indexedDB !== "undefined") {
      await getOfflineDb()
        .flashcards.delete(id)
        .catch(() => {});
    }
    if (id.startsWith("local-")) return;
    try {
      await deleteFlashcard(id);
    } catch (error) {
      if (error instanceof ApiError && error.status === 404) return;
      if (error instanceof ApiError && error.status >= 400 && error.status < 500) {
        if (previous) {
          setCards((prev) => sortByDue([...prev, previous]));
          if (typeof indexedDB !== "undefined") {
            await getOfflineDb()
              .flashcards.put(previous)
              .catch(() => {});
          }
        }
        setSyncNotice(error.message);
        return;
      }
      setSyncNotice(
        "Removed on this device only; server deletion failed and this card may reappear on reload."
      );
    }
  };

  const statusLabel =
    syncMode === "synced"
      ? "synced with your account"
      : syncMode === "session"
        ? "synced for this session"
        : syncMode === "offline"
          ? "stored offline on this device"
          : "syncing…";

  return (
    <main className="v2-page">
      <div className="v2-page-head">
        <div>
          <p className="v2-eyebrow">
            <Layers size={14} aria-hidden="true" /> FSRS Spaced Repetition
          </p>
          <h1>Reading Flashcards</h1>
          <p className="v2-subtitle">
            {dueCards.length} due now · {cards.length} total cards {statusLabel}.
          </p>
          {syncNotice && (
            <p className="v2-subtitle" role="status">
              {syncNotice}
            </p>
          )}
        </div>
        <a className="outline" href="/api/export/obsidian" download="shruti-obsidian-vault.zip">
          <Download size={15} aria-hidden="true" />
          Export Obsidian Vault
        </a>
      </div>

      <section className="flashcard-stage" aria-live="polite">
        {activeCard ? (
          <div className="flashcard-card">
            <div className="flashcard-meta">
              <span>
                {books.find((b) => b.id === activeCard.bookId)?.title ?? activeCard.bookId}
              </span>
              <span>Reps: {activeCard.reps}</span>
            </div>
            <p className="flashcard-front">{activeCard.front}</p>
            {revealed ? (
              <>
                <div className="flashcard-back">{activeCard.back}</div>
                <fieldset
                  className="flashcard-ratings"
                  style={{ border: 0, padding: 0, margin: 0 }}
                >
                  <legend className="visually-hidden">Rate recall</legend>
                  {RATING_BUTTONS.map((btn) => (
                    <button
                      key={btn.rating}
                      type="button"
                      className={`outline flashcard-rate-${btn.rating}`}
                      onClick={() => void handleReview(btn.rating)}
                    >
                      <kbd>{btn.rating}</kbd> {btn.label}
                    </button>
                  ))}
                </fieldset>
              </>
            ) : (
              <button type="button" className="primary" onClick={() => setRevealed(true)}>
                <RotateCw size={15} aria-hidden="true" />
                Reveal Answer (Space)
              </button>
            )}
          </div>
        ) : (
          <div className="flashcard-done">
            <h2>All caught up</h2>
            <p>
              Every card is scheduled ahead via FSRS. Create a new card below to keep building
              retention.
            </p>
          </div>
        )}
      </section>

      <section className="flashcard-creator">
        <h2>Add a Flashcard</h2>
        <form onSubmit={(e) => void handleCreate(e)} className="flashcard-form">
          <label>
            Book
            <select value={bookId} onChange={(e) => setBookId(e.target.value)}>
              {books.map((book) => (
                <option key={book.id} value={book.id}>
                  {book.title}
                </option>
              ))}
            </select>
          </label>
          <label>
            Prompt (Front)
            <input
              type="text"
              value={front}
              onChange={(e) => setFront(e.target.value)}
              placeholder="What question should challenge you?"
              maxLength={400}
            />
          </label>
          <label>
            Insight (Back)
            <textarea
              value={back}
              onChange={(e) => setBack(e.target.value)}
              placeholder="Key thesis, quote paraphrase, or counterargument"
              rows={3}
              maxLength={1200}
            />
          </label>
          <button
            type="submit"
            className="primary"
            disabled={saving || !front.trim() || !back.trim()}
          >
            <Plus size={15} aria-hidden="true" />
            {saving ? "Saving…" : "Save Card"}
          </button>
        </form>
      </section>

      {cards.length > 0 && (
        <section className="flashcard-deck">
          <h2>Deck ({cards.length})</h2>
          <ul>
            {cards.map((card) => (
              <li key={card.id}>
                <div>
                  <strong>{card.front}</strong>
                  <small>
                    Due {new Date(card.dueAt).toLocaleDateString()} · Stability{" "}
                    {card.stability.toFixed(1)}
                  </small>
                </div>
                <button
                  type="button"
                  className="icon-button"
                  aria-label={`Delete card ${card.front}`}
                  onClick={() => void handleDelete(card.id)}
                >
                  <Trash2 size={15} />
                </button>
              </li>
            ))}
          </ul>
        </section>
      )}
    </main>
  );
}
export default FlashcardsView;
