import React, { useEffect, useState } from "react";
import { createRoot } from "react-dom/client";
import { ArrowRight, BookOpen, MessageSquare, Radio } from "lucide-react";
import type { Book, HealthResponse, JournalEntry, Message } from "@book-tale/shared";
import {
  deleteJournalRemote,
  getJournalRemote,
  request,
  saveJournalRemote,
  updateJournalNoteRemote,
} from "./api";
import { Home } from "./components/Home";
import { Library } from "./components/Library";
import { Narration } from "./components/Narration";
import { BookReader } from "./components/BookReader";
import { Debate } from "./components/Debate";
import { Journal } from "./components/Journal";
import { BookCover } from "./components/BookCover";
import {
  deleteJournalEntry,
  listJournal,
  saveJournalEntry,
  updateJournalNote,
} from "./journal";
import "./style.css";

function App() {
  const [books, setBooks] = useState<Book[]>([]);
  const [health, setHealth] = useState<HealthResponse>();
  const [route, setRoute] = useState(location.hash);
  const [lastBook, setLastBook] = useState("");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [journalEntries, setJournalEntries] = useState<JournalEntry[]>(() => listJournal());

  useEffect(() => {
    const update = () => {
      setRoute(location.hash);
      window.scrollTo({ top: 0 });
    };
    window.addEventListener("hashchange", update);
    return () => window.removeEventListener("hashchange", update);
  }, []);

  useEffect(() => {
    async function load() {
      try {
        // Establish the upload-owner cookie before subsequent API calls.
        setBooks(await request<Book[]>("/api/books"));
        const nextHealth = await request<HealthResponse>("/api/health");
        setHealth(nextHealth);
        if (nextHealth.dbReady) {
          try {
            const remote = await getJournalRemote();
            if (remote.persistent) {
              const local = listJournal();
              const merged = new Map<string, JournalEntry>();
              for (const entry of remote.entries) merged.set(entry.id, entry);
              for (const entry of local) {
                if (!merged.has(entry.id)) {
                  merged.set(entry.id, entry);
                  void saveJournalRemote(entry).catch(() => {});
                }
              }
              const sorted = [...merged.values()].sort((a, b) =>
                b.savedAt.localeCompare(a.savedAt)
              );
              setJournalEntries(sorted);
            }
          } catch {
            // Keep local journal entries visible if remote sync fails temporarily.
          }
        }
      } catch (err) {
        setError(err instanceof Error ? err.message : "Unable to load the library.");
      } finally {
        setLoading(false);
      }
    }
    void load();
  }, []);

  const isStory = route.startsWith("#/story/");
  const isRead = route === "#/read" || route.startsWith("#/read/");
  const isDebate = route.startsWith("#/debate/");
  const isJournal = route === "#/journal";
  const isLibrary = route === "#/library";
  const isHome = !isStory && !isRead && !isDebate && !isJournal && !isLibrary;
  const rawBookId = isStory || isRead || isDebate ? route.split("/")[2] ?? "" : "";
  let bookId = rawBookId;
  try {
    bookId = decodeURIComponent(rawBookId);
  } catch {
    bookId = rawBookId;
  }
  const book = books.find((item) => item.id === bookId);

  function start(selectedBook: Book) {
    setLastBook(selectedBook.id);
    location.hash = "/debate/" + selectedBook.id;
    window.scrollTo({ top: 0 });
  }

  function startStory(selectedBook: Book) {
    setLastBook(selectedBook.id);
    location.hash = "/story/" + selectedBook.id;
  }

  function startRead(selectedBook: Book) {
    setLastBook(selectedBook.id);
    location.hash = "/read/" + selectedBook.id;
    window.scrollTo({ top: 0 });
  }

  async function handleDeleteBook(target: Book) {
    await request<{ deleted: true; id: string }>(`/api/books/${target.id}`, {
      method: "DELETE",
    });
    setBooks((previous) => previous.filter((item) => item.id !== target.id));
    if (lastBook === target.id) setLastBook("");
    if (route === "#/debate/" + target.id || route === "#/read/" + target.id || route === "#/story/" + target.id) {
      location.hash = "/library";
    }
  }

  function handleSaveJournal(payload: {
    book: Book;
    messages: Message[];
    mode: "demo" | "live";
    recapNote?: string;
  }): JournalEntry {
    const { entry, entries } = saveJournalEntry({
      bookId: payload.book.id,
      bookTitle: payload.book.title,
      bookAuthor: payload.book.author,
      bookGenre: payload.book.genre,
      thesis: payload.book.thesis,
      mode: payload.mode,
      turnCount: Math.ceil(payload.messages.length / 2),
      messages: payload.messages,
      recapNote: payload.recapNote,
    });
    setJournalEntries(entries);
    if (health?.dbReady) {
      void saveJournalRemote(entry).catch(() => {});
    }
    return entry;
  }

  return (
    <div className="app-shell">
      <a className="skip-link" href="#main-content" onClick={event => {
        event.preventDefault();
        document.getElementById("main-content")?.focus();
      }}>
        Skip to content
      </a>

      <header className="site-header">
        <div className="header-inner">
          <a className="brand" href="#/" aria-label="Shruti home">
            <span className="brand-mark" aria-hidden="true">
              <BookOpen size={20} strokeWidth={1.9} />
            </span>
            <span className="brand-word">Shruti</span>
          </a>

          <nav className="main-nav" aria-label="Main navigation">
            <a
              className={isHome ? "active" : ""}
              aria-current={isHome ? "page" : undefined}
              href="#/"
            >
              Home
            </a>
            <a
              className={isLibrary ? "active" : ""}
              aria-current={isLibrary ? "page" : undefined}
              href="#/library"
            >
              Library
            </a>
            <a
              className={isRead || isStory ? "active" : ""}
              aria-current={isRead || isStory ? "page" : undefined}
              href={lastBook ? "#/read/" + lastBook : "#/read/"}
            >
              Read
            </a>
            <a
              className={isDebate ? "active" : ""}
              aria-current={isDebate ? "page" : undefined}
              href={lastBook ? "#/debate/" + lastBook : "#/debate/"}
            >
              Debate
            </a>
            <a
              className={isJournal ? "active" : ""}
              aria-current={isJournal ? "page" : undefined}
              href="#/journal"
            >
              Journal
              {journalEntries.length > 0 && (
                <span className="nav-count">{journalEntries.length}</span>
              )}
            </a>
          </nav>

          <div className="header-status">
            {health && (
              <span
                className={`mode-badge ${health.mode}`}
                title={
                  health.mode === "live"
                    ? "Connected to live Sarvam AI model"
                    : "Running scripted demo replies with no credits used"
                }
              >
                <Radio size={12} />
                {health.mode === "live" ? "Live AI" : "Demo mode"}
              </span>
            )}
          </div>
        </div>
      </header>

      <div id="main-content" className="app-main" tabIndex={-1}>
        {loading ? (
          <div className="loading-state" role="status">
            <div className="loading-book-pulse" aria-hidden="true">
              <BookOpen size={30} strokeWidth={1.5} />
            </div>
            <p>Opening your library…</p>
          </div>
        ) : error ? (
          <div className="empty-state">
            <div className="empty-state-icon">
              <BookOpen size={28} strokeWidth={1.6} />
            </div>
            <h1>We couldn’t open the library.</h1>
            <p role="alert">{error}</p>
            <button type="button" className="primary" onClick={() => location.reload()}>
              Try again
            </button>
          </div>
        ) : isJournal ? (
          <Journal
            entries={journalEntries}
            books={books}
            health={health}
            onUpdateNote={(id, note) => {
              setJournalEntries(updateJournalNote(id, note));
              if (health?.dbReady) void updateJournalNoteRemote(id, note).catch(() => {});
            }}
            onDelete={(id) => {
              setJournalEntries(deleteJournalEntry(id));
              if (health?.dbReady) void deleteJournalRemote(id).catch(() => {});
            }}
            onStartBook={start}
          />
        ) : isStory ? (
          book ? (
            <BookReader
              key={book.id}
              book={book}
              live={health?.mode === "live" && Boolean(health?.voiceReady)}
              onDebate={() => start(book)}
              onBookUpdated={(updated) =>
                setBooks((previous) =>
                  previous.map((item) => (item.id === updated.id ? updated : item))
                )
              }
            />
          ) : (
            <main className="empty-state">
              <h1>Book unavailable</h1>
              <a className="outline" href="#/library">Return to library</a>
            </main>
          )
        ) : isRead ? (
          book ? (
            <Narration
              key={book.id}
              book={book}
              books={books}
              health={health}
              onSelectRead={startRead}
              onDebate={start}
            />
          ) : (
            <main className="choose-book-state">
              <div className="empty-state-icon">
                <BookOpen size={28} strokeWidth={1.6} />
              </div>
              <h1>Choose a book to read &amp; narrate</h1>
              <p>
                Open an uploaded PDF page by page, explore curated pilot cards and
                sacred texts, translate or code-switch any passage, and listen with
                Sarvam voices.
              </p>
              <div className="quick-pick-grid">
                {books.slice(0, 4).map((item) => (
                  <button
                    type="button"
                    key={item.id}
                    className="quick-pick-card"
                    onClick={() => startRead(item)}
                  >
                    <BookCover book={item} />
                    <strong>{item.title}</strong>
                    <small>{item.author}</small>
                  </button>
                ))}
              </div>
              <a className="outline" href="#/library">
                Explore the full library <ArrowRight size={16} />
              </a>
            </main>
          )
        ) : isDebate ? (
          book ? (
            <Debate
              key={book.id}
              book={book}
              books={books}
              health={health}
              onSelect={start}
              onDeleteBook={handleDeleteBook}
              onEnd={() => {
                location.hash = "/library";
              }}
              onSaveJournal={handleSaveJournal}
            />
          ) : (
            <main className="choose-book-state">
              <div className="empty-state-icon">
                <MessageSquare size={28} strokeWidth={1.6} />
              </div>
              <h1>Choose a book to debate</h1>
              <p>
                Read or listen to a featured title before starting a Socratic
                conversation, or explore the full library.
              </p>
              <div className="quick-pick-grid">
                {books.slice(0, 4).map((item) => (
                  <button
                    type="button"
                    key={item.id}
                    className="quick-pick-card"
                    onClick={() => start(item)}
                  >
                    <BookCover book={item} />
                    <strong>{item.title}</strong>
                    <small>{item.author}</small>
                  </button>
                ))}
              </div>
              <a className="outline" href="#/library">
                Explore the full library <ArrowRight size={16} />
              </a>
            </main>
          )
        ) : isHome ? (
          <Home books={books} onStart={startStory} />
        ) : (
          <Library
            books={books}
            onUploaded={(uploaded) => setBooks((previous) => [uploaded, ...previous])}
            onDeleted={handleDeleteBook}
            onStart={startStory}
          />
        )}
      </div>
    </div>
  );
}

createRoot(document.getElementById("root")!).render(<App />);
