import type { Book } from "@book-tale/shared";
import { ArrowRight, BookOpen, Layers, Plus, RotateCw, Search, Trash2, X } from "lucide-react";
import {
  type ReactNode,
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { type Card, createEmptyCard, fsrs, type Grade, Rating, type State } from "ts-fsrs";
import {
  ApiError,
  type ApiFlashcardRecord,
  createFlashcard,
  deleteFlashcard,
  listFlashcards,
  reviewFlashcard,
} from "../../api";
import { BookCover } from "../../components/BookCover";
import { getOfflineDb, type OfflineFlashcardRecord } from "../../offline/db";
import "./FlashcardCupboard.css";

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
  const [revealedId, setRevealedId] = useState("");
  const [query, setQuery] = useState("");
  const [dueOnly, setDueOnly] = useState(false);
  const [openDeck, setOpenDeck] = useState<{ bookId: string } | "all" | null>(null);
  const openingOrigin = useRef<DOMRect | undefined>(undefined);
  const lampRef = useRef<HTMLSpanElement>(null);
  const [practiced, setPracticed] = useState<Set<string> | null>(null);
  const [front, setFront] = useState("");
  const [back, setBack] = useState("");
  const selectedBook =
    openDeck && openDeck !== "all"
      ? (books.find(({ id }) => id === openDeck.bookId) ?? null)
      : null;
  const deckIsOpen = openDeck === "all" || Boolean(selectedBook);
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

  const visibleCards = useMemo(() => {
    const bookIds = new Set(books.map(({ id }) => id));
    return cards.filter(({ bookId }) => bookIds.has(bookId));
  }, [books, cards]);

  const dueCards = useMemo(() => {
    const nowMs = Date.now();
    return visibleCards.filter((card) => new Date(card.dueAt).getTime() <= nowMs);
  }, [visibleCards]);
  const dueIds = useMemo(() => new Set(dueCards.map(({ id }) => id)), [dueCards]);
  const deckStats = useMemo(() => {
    const counts = new Map<string, { total: number; due: number }>();
    for (const card of visibleCards) {
      const count = counts.get(card.bookId) ?? { total: 0, due: 0 };
      count.total++;
      if (dueIds.has(card.id)) count.due++;
      counts.set(card.bookId, count);
    }
    return counts;
  }, [visibleCards, dueIds]);
  const matchingBooks = books.filter(
    (book) =>
      (!dueOnly || deckStats.get(book.id)?.due) &&
      `${book.title} ${book.author}`.toLocaleLowerCase().includes(query.trim().toLocaleLowerCase())
  );
  const deck = selectedBook
    ? visibleCards.filter((card) => card.bookId === selectedBook.id)
    : visibleCards;
  const deckDue = selectedBook
    ? dueCards.filter((card) => card.bookId === selectedBook.id)
    : dueCards;
  const activeCard = deckIsOpen
    ? practiced
      ? deck.find((card) => !practiced.has(card.id))
      : deckDue[0]
    : undefined;
  const revealed = Boolean(activeCard && revealedId === activeCard.id);

  function openBook(target: Book | "all", trigger?: HTMLButtonElement) {
    openingOrigin.current = trigger?.querySelector(".cards-cover-wrap")?.getBoundingClientRect();
    setOpenDeck(target === "all" ? target : { bookId: target.id });
    setRevealedId("");
    setPracticed(null);
    setFront("");
    setBack("");
  }

  function closeBook() {
    setOpenDeck(null);
    setRevealedId("");
    setPracticed(null);
  }

  function nextPracticeCard() {
    if (!activeCard) return;
    setPracticed((previous) => new Set([...(previous ?? []), activeCard.id]));
    setRevealedId("");
  }

  const handleReview = useCallback(
    async (rating: 1 | 2 | 3 | 4) => {
      if (!activeCard) return;
      const previous = activeCard;
      const optimistic = scheduleNextReview(activeCard, rating);
      setRevealedId("");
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

  function handleBookKeys(event: React.KeyboardEvent) {
    if (event.altKey || event.ctrlKey || event.metaKey || event.defaultPrevented || !activeCard)
      return;
    const target = event.target;
    if (
      target instanceof HTMLElement &&
      target.closest("input, textarea, select, [contenteditable]")
    )
      return;
    if (
      event.key === " " &&
      !revealed &&
      !(target instanceof HTMLElement && target.closest("button, a, summary"))
    ) {
      event.preventDefault();
      setRevealedId(activeCard.id);
    } else if (revealed && !practiced && ["1", "2", "3", "4"].includes(event.key)) {
      event.preventDefault();
      void handleReview(Number(event.key) as 1 | 2 | 3 | 4);
    }
  }

  const handleCreate = async (event: React.FormEvent) => {
    event.preventDefault();
    const trimmedFront = front.trim();
    const trimmedBack = back.trim();
    const bookId = selectedBook?.id;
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
      setSyncNotice("Card saved on this device while offline.");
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

  const statusLabel = {
    loading: "Syncing cards…",
    synced: "Synced with your account",
    session: "Saved for this session",
    offline: "Stored on this device",
  }[syncMode];

  return (
    <main className="v2-page cards-room">
      <header className="cards-room-header">
        <div>
          <p className="cards-kicker">
            <Layers size={14} aria-hidden="true" /> Your study cupboard
          </p>
          <h1>Reading Flashcards</h1>
          <p>Open a book to revisit its ideas. Every title has a place for your cards.</p>
          <p className="cards-sync" role="status">
            {syncNotice || statusLabel}
          </p>
        </div>
        <div className="cards-tally">
          <div>
            <strong>{dueCards.length}</strong>
            <span>Due now</span>
          </div>
          <div>
            <strong>{visibleCards.length}</strong>
            <span>Saved cards</span>
          </div>
          {dueCards.length > 0 && (
            <button type="button" className="outline" onClick={() => openBook("all")}>
              Review all due <ArrowRight size={15} aria-hidden="true" />
            </button>
          )}
        </div>
      </header>

      <section
        className="cards-cupboard"
        aria-label="Bookshelf"
        onPointerMove={(event) => {
          if (event.pointerType !== "mouse" || !lampRef.current) return;
          const bounds = event.currentTarget.getBoundingClientRect();
          lampRef.current.style.transform = `translate3d(${event.clientX - bounds.left}px, ${event.clientY - bounds.top}px, 0)`;
        }}
      >
        <span className="cards-cupboard-lamp" ref={lampRef} aria-hidden="true" />
        <div className="cards-cupboard-tools">
          <fieldset className="cards-shelf-filters">
            <legend className="visually-hidden">Show books</legend>
            <button type="button" aria-pressed={!dueOnly} onClick={() => setDueOnly(false)}>
              All books
            </button>
            <button type="button" aria-pressed={dueOnly} onClick={() => setDueOnly(true)}>
              Due now
            </button>
          </fieldset>
          <label className="cards-search">
            <Search size={16} aria-hidden="true" />
            <input
              aria-label="Find a book"
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              placeholder="Find a book or author"
            />
            {query && (
              <button type="button" aria-label="Clear search" onClick={() => setQuery("")}>
                <X size={16} />
              </button>
            )}
          </label>
        </div>

        {matchingBooks.length > 0 ? (
          <ul className="cards-shelves">
            {matchingBooks.map((book) => {
              const { total, due } = deckStats.get(book.id) ?? { total: 0, due: 0 };
              return (
                <li
                  className={`cards-shelf-bay${selectedBook?.id === book.id ? " is-pulled" : ""}`}
                  key={book.id}
                >
                  <button
                    type="button"
                    className="cards-shelf-book"
                    onClick={(event) => openBook(book, event.currentTarget)}
                    aria-haspopup="dialog"
                  >
                    <span className="cards-cover-wrap" aria-hidden="true">
                      <BookCover book={book} compact />
                    </span>
                    <span className="cards-shelf-book-title">{book.title}</span>
                    <span className={due ? "cards-shelf-count has-due" : "cards-shelf-count"}>
                      {due
                        ? `${due} due`
                        : total
                          ? `${total} ${total === 1 ? "card" : "cards"}`
                          : "No cards yet"}
                    </span>
                  </button>
                </li>
              );
            })}
          </ul>
        ) : (
          <div className="cards-shelf-empty" role="status">
            <BookOpen size={25} aria-hidden="true" />
            {query
              ? "No books match that search."
              : dueOnly
                ? "No books have cards due right now."
                : "Your books will appear here."}
          </div>
        )}
        <div className="cards-cupboard-foot" aria-hidden="true" />
      </section>

      {deckIsOpen && (
        <FlashcardBookDialog
          book={selectedBook}
          origin={openingOrigin.current}
          due={deckDue.length}
          total={deck.length}
          onClose={closeBook}
        >
          <section
            className="cards-review"
            aria-label="Flashcard review"
            onKeyDown={handleBookKeys}
          >
            {activeCard ? (
              <div className="flashcard-card" key={activeCard.id} aria-live="polite">
                <div className="flashcard-meta">
                  <span>{practiced ? "Practice" : "Scheduled review"}</span>
                  <span>
                    {practiced
                      ? `${practiced.size + 1} of ${deck.length}`
                      : `${deckDue.length} due`}
                  </span>
                </div>
                {!selectedBook && (
                  <p className="cards-kicker">
                    {books.find((book) => book.id === activeCard.bookId)?.title ??
                      activeCard.bookId}
                  </p>
                )}
                <p className="flashcard-front">{activeCard.front}</p>
                {revealed ? (
                  <>
                    <div className="flashcard-back">{activeCard.back}</div>
                    {practiced ? (
                      <button type="button" className="primary" onClick={nextPracticeCard}>
                        {practiced.size + 1 >= deck.length ? "Finish practice" : "Next card"}{" "}
                        <ArrowRight size={15} aria-hidden="true" />
                      </button>
                    ) : (
                      <fieldset className="flashcard-ratings cards-ratings">
                        <legend className="visually-hidden">Rate recall</legend>
                        {RATING_BUTTONS.map(({ rating, label }) => (
                          <button
                            key={rating}
                            type="button"
                            className={`outline flashcard-rate-${rating}`}
                            onClick={() => void handleReview(rating)}
                          >
                            <kbd>{rating}</kbd> {label}
                          </button>
                        ))}
                      </fieldset>
                    )}
                  </>
                ) : (
                  <button
                    type="button"
                    className="primary cards-reveal"
                    onClick={() => setRevealedId(activeCard.id)}
                  >
                    <RotateCw size={15} aria-hidden="true" /> Reveal answer
                  </button>
                )}
              </div>
            ) : (
              <div className="cards-review-empty" aria-live="polite">
                <BookOpen size={26} aria-hidden="true" />
                <h3>
                  {syncMode === "loading"
                    ? "Loading cards…"
                    : practiced
                      ? "Practice complete"
                      : deck.length
                        ? "All caught up"
                        : "Start this deck"}
                </h3>
                <p>
                  {syncMode === "loading"
                    ? "Checking your review schedule."
                    : practiced
                      ? "Your scheduled review dates are unchanged."
                      : deck.length
                        ? "No cards are due for review."
                        : "Add a question and an answer to make your first flashcard."}
                </p>
                {selectedBook && deck.length > 0 && (
                  <button
                    type="button"
                    className="outline"
                    onClick={() => {
                      setRevealedId("");
                      setPracticed(new Set());
                    }}
                  >
                    {practiced ? "Practice again" : "Practice cards"}
                  </button>
                )}
              </div>
            )}

            {syncNotice && (
              <p className="cards-notice" role="status">
                {syncNotice}
              </p>
            )}

            {selectedBook && (
              <details className="cards-book-details" open={deck.length === 0 ? true : undefined}>
                <summary>
                  <Plus size={16} aria-hidden="true" /> Add a flashcard
                </summary>
                <form onSubmit={(event) => void handleCreate(event)} className="flashcard-form">
                  <label>
                    Question
                    <input
                      value={front}
                      onChange={(event) => setFront(event.target.value)}
                      placeholder="What idea do you want to remember?"
                      maxLength={400}
                      disabled={saving}
                    />
                  </label>
                  <label>
                    Answer
                    <textarea
                      value={back}
                      onChange={(event) => setBack(event.target.value)}
                      placeholder="Write the answer in your own words"
                      rows={3}
                      maxLength={1200}
                      disabled={saving}
                    />
                  </label>
                  <button
                    type="submit"
                    className="primary"
                    disabled={saving || !front.trim() || !back.trim()}
                  >
                    <Plus size={15} aria-hidden="true" /> {saving ? "Saving…" : "Save card"}
                  </button>
                </form>
              </details>
            )}

            {deck.length > 0 && (
              <details className="cards-book-details flashcard-deck">
                <summary>Manage deck ({deck.length})</summary>
                <ul>
                  {deck.map((card) => (
                    <li key={card.id}>
                      <div>
                        <strong>{card.front}</strong>
                        <small>Due {new Date(card.dueAt).toLocaleDateString()}</small>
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
              </details>
            )}
          </section>
        </FlashcardBookDialog>
      )}
    </main>
  );
}

function FlashcardBookDialog({
  book,
  origin,
  due,
  total,
  onClose,
  children,
}: {
  book: Book | null;
  origin?: DOMRect;
  due: number;
  total: number;
  onClose: () => void;
  children: ReactNode;
}) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const flightRef = useRef<HTMLDivElement>(null);
  const flightAnimation = useRef<Animation | null>(null);
  const closeRef = useRef<HTMLButtonElement>(null);
  const coverRef = useRef<HTMLDivElement>(null);
  const [phase, setPhase] = useState<"lift" | "turn" | "ready">("lift");

  useLayoutEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    const media = window.matchMedia("(prefers-reduced-motion: reduce)");
    dialog.showModal();
    const cover = coverRef.current?.getBoundingClientRect();
    const flight = flightRef.current;
    let animation: Animation | undefined;
    let cancelled = false;
    if (media.matches) {
      setPhase("ready");
    } else if (
      !origin?.width ||
      !origin.height ||
      !cover?.width ||
      !cover.height ||
      !flight ||
      typeof flight.animate !== "function"
    ) {
      setPhase("turn");
    } else {
      const dx = origin.left - cover.left;
      const dy = origin.top - cover.top;
      const sx = origin.width / cover.width;
      const sy = origin.height / cover.height;
      Object.assign(flight.style, {
        top: `${cover.top}px`,
        left: `${cover.left}px`,
        width: `${cover.width}px`,
        height: `${cover.height}px`,
      });
      animation = flight.animate(
        [
          { transform: `translate3d(${dx}px, ${dy}px, 0) scale(${sx}, ${sy}) rotate(-2deg)` },
          {
            transform: `translate3d(${dx * 0.94}px, ${dy * 0.94 - 20}px, 0) scale(${sx * 1.09}, ${sy * 1.09}) rotate(-7deg)`,
            offset: 0.23,
          },
          {
            transform: `translate3d(${dx * 0.26}px, ${dy * 0.26 - 34}px, 0) scale(${sx * 0.22 + 0.78}, ${sy * 0.22 + 0.78}) rotate(-5deg)`,
            offset: 0.69,
          },
          { transform: "translate3d(0, -3px, 0) scale(1) rotate(-0.7deg)", offset: 0.92 },
          { transform: "translate3d(0, 0, 0) scale(1) rotate(0)" },
        ],
        { duration: 1010, easing: "cubic-bezier(.2,.55,.25,1)", fill: "forwards" }
      );
      flightAnimation.current = animation;

      void animation.finished
        .then(() => {
          if (!cancelled) setPhase(media.matches ? "ready" : "turn");
        })
        .catch(() => {});
    }

    const onMotionPreference = () => {
      if (!media.matches) return;
      animation?.cancel();
      setPhase("ready");
    };
    media.addEventListener("change", onMotionPreference);
    return () => {
      media.removeEventListener("change", onMotionPreference);
      cancelled = true;
      animation?.cancel();
      flightAnimation.current = null;
      dialog.close();
    };
  }, [origin]);

  return (
    <dialog
      ref={dialogRef}
      className="cards-book-dialog"
      data-phase={phase}
      aria-labelledby="cards-open-title"
      onCancel={(event) => {
        event.preventDefault();
        onClose();
      }}
    >
      <div className="cards-book-toolbar">
        <button type="button" ref={closeRef} onClick={onClose}>
          <X size={16} aria-hidden="true" /> Back to cupboard
        </button>
        {phase !== "ready" && (
          <button
            type="button"
            className="cards-open-skip"
            onClick={() => {
              flightAnimation.current?.cancel();
              setPhase("ready");
              closeRef.current?.focus({ preventScroll: true });
            }}
          >
            Skip opening
          </button>
        )}
      </div>
      <div className="cards-open-book">
        <div className="cards-book-title-page">
          {book ? (
            <div className="cards-book-frontispiece" aria-hidden="true">
              <BookCover book={book} compact />
            </div>
          ) : (
            <Layers size={46} aria-hidden="true" />
          )}
          <h2 id="cards-open-title">{book?.title ?? "All due cards"}</h2>
          {book && <p>{book.author}</p>}
          <small>
            {due} due · {total} saved
          </small>
        </div>
        <div className="cards-book-review-page" inert={phase !== "ready"}>
          {children}
        </div>
        <div className="cards-flipping-cover" ref={coverRef} aria-hidden="true">
          <div className="cards-flipping-front">
            {book ? <BookCover book={book} compact /> : <Layers size={47} />}
          </div>
          <div className="cards-flipping-back">
            <BookOpen size={39} />
          </div>
        </div>
        <span className="cards-spread-bookmark" aria-hidden="true" />
        <div className="cards-page-shadow" aria-hidden="true" />
        <div className="cards-turn-leaf cards-turn-leaf-first" aria-hidden="true">
          <span />
          <span />
        </div>
        <div className="cards-turn-leaf cards-turn-leaf-middle" aria-hidden="true">
          <span />
          <span />
        </div>
        <div className="cards-opening-dust" aria-hidden="true">
          <i />
          <i />
          <i />
          <i />
          <i />
          <i />
        </div>
        <div
          className="cards-turn-leaf cards-turn-leaf-last"
          aria-hidden="true"
          onAnimationEnd={() => setPhase("ready")}
        >
          <span />
          <span />
        </div>
      </div>
      {phase === "lift" && origin && (
        <div className="cards-book-flight" ref={flightRef} aria-hidden="true">
          {book && <BookCover book={book} compact />}
        </div>
      )}
    </dialog>
  );
}

export default FlashcardsView;
