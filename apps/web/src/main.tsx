import React, { lazy, Suspense, useCallback, useEffect, useRef, useState } from "react";
import { createRoot } from "react-dom/client";
import { QueryClientProvider } from "@tanstack/react-query";
import "./brand.css";
import "./style.css";
import "./workspace-motion.css";
import {
  ArrowRight,
  BookOpen,
  BookOpenText,
  GitBranch,
  House,
  KeyRound,
  Layers,
  LibraryBig,
  MessageSquare,
  MessagesSquare,
  NotebookPen,
  Radio,
  Search,
  X,
} from "lucide-react";
import type { AuthUser, Book, HealthResponse, JournalCitationSummary, JournalEntry, Message } from "@book-tale/shared";
import {
  ApiError,
  clearDebatePassageSeed,
  clearUserSessionPrefs,
  deleteJournalRemote,
  getAuthMe,
  getJournalRemote,
  getSarvamKeyStatus,
  logoutUser,
  request,
  saveJournalRemote,
  setActiveStorageUser,
  updateJournalNoteRemote,
} from "./api";
import { audioEngine } from "./audio/audioEngine";
import { AuthPage } from "./components/AuthPage";
import { ProfilePage } from "./components/ProfilePage";
import { Library } from "./components/Library";
import { Narration } from "./components/Narration";
import { BookReader } from "./components/BookReader";
import { Debate } from "./components/Debate";
import { Journal } from "./components/Journal";
import { BookCover } from "./components/BookCover";
import {
  clearJournalDeleted,
  clearJournalDirty,
  deleteJournalEntry,
  listJournal,
  markJournalDeleted,
  markJournalDirty,
  mergeRemoteAndLocalJournal,
  readJournalSyncState,
  replaceJournalCache,
  saveJournalEntry,
  setJournalStorageUser,
  updateJournalNote,
} from "./journal";
import { ErrorBoundary } from "./components/ErrorBoundary";
import { CommandPalette } from "./components/CommandPalette";
import { KeyboardShortcutsModal } from "./components/KeyboardShortcutsModal";
import { ThemeSwitcher } from "./components/ThemeSwitcher";
import { cacheBooksOffline } from "./offline/db";
import { queryClient } from "./queryClient";
import { setReaderPrefsStorageScope } from "./stores/useReaderPrefsStore";
import { setVoicePrefsStorageScope } from "./stores/useVoiceSettingsStore";
import { applyTheme, readStoredTheme } from "./theme";

const FlashcardsView = lazy(() => import("./features/srs/FlashcardsView"));
const KnowledgeGraphView = lazy(() => import("./features/graph/KnowledgeGraphView"));

applyTheme(readStoredTheme());

function App() {
  const [books, setBooks] = useState<Book[]>([]);
  const [health, setHealth] = useState<HealthResponse>();
  const [authEnabled, setAuthEnabled] = useState(false);
  const [user, setUser] = useState<AuthUser | null>(null);
  const [authChecked, setAuthChecked] = useState(false);
  const [route, setRoute] = useState(location.hash);
  const [lastBook, setLastBook] = useState("");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [journalEntries, setJournalEntries] = useState<JournalEntry[]>([]);
  const [journalSyncError, setJournalSyncError] = useState("");
  const [signingOut, setSigningOut] = useState(false);
  const [hasSarvamKey, setHasSarvamKey] = useState<boolean | null>(null);
  const [isOffline, setIsOffline] = useState(() =>
    typeof navigator !== "undefined" ? !navigator.onLine : false
  );
  const [showKeyReminder, setShowKeyReminder] = useState(false);
  const [paletteOpen, setPaletteOpen] = useState(false);
  const [shortcutsOpen, setShortcutsOpen] = useState(false);
  const dbReadyRef = useRef(false);
  dbReadyRef.current = Boolean(health?.dbReady);

  const flushPendingJournalSync = useCallback(async () => {
    if (!dbReadyRef.current) return;
    const syncState = readJournalSyncState();
    if (syncState.dirtyIds.length === 0 && syncState.deletedIds.length === 0) {
      setJournalSyncError("");
      return;
    }
    const localById = new Map(listJournal().map((entry) => [entry.id, entry]));
    let failed = false;

    for (const id of syncState.deletedIds) {
      try {
        await deleteJournalRemote(id);
        clearJournalDeleted(id);
      } catch (err) {
        if (err instanceof ApiError && err.status === 404) {
          clearJournalDeleted(id);
        } else {
          failed = true;
        }
      }
    }

    for (const id of syncState.dirtyIds) {
      const entry = localById.get(id);
      if (!entry) {
        clearJournalDirty(id);
        continue;
      }
      try {
        await saveJournalRemote(entry);
        clearJournalDirty(id);
      } catch {
        failed = true;
      }
    }

    setJournalSyncError(
      failed
        ? "Some journal changes are saved on this device only and couldn't sync to the cloud yet."
        : ""
    );
  }, []);

  useEffect(() => {
    const onOnline = () => {
      setIsOffline(false);
      void flushPendingJournalSync();
    };
    const onOffline = () => setIsOffline(true);
    window.addEventListener("online", onOnline);
    window.addEventListener("offline", onOffline);
    return () => {
      window.removeEventListener("online", onOnline);
      window.removeEventListener("offline", onOffline);
    };
  }, [flushPendingJournalSync]);
  const [reminderDismissed, setReminderDismissed] = useState(() => {
    try {
      return window.sessionStorage.getItem("shruti.sarvam-key-reminder-dismissed") === "1";
    } catch {
      return false;
    }
  });
  const loadSeqRef = useRef(0);
  const pendingRouteRef = useRef<string | null>(null);

  const maybeShowKeyReminder = useCallback(() => {
    if (hasSarvamKey === false && !reminderDismissed && health?.mode === "live") {
      setShowKeyReminder(true);
    }
  }, [hasSarvamKey, reminderDismissed, health?.mode]);

  const dismissKeyReminder = useCallback(() => {
    setShowKeyReminder(false);
    setReminderDismissed(true);
    try {
      window.sessionStorage.setItem("shruti.sarvam-key-reminder-dismissed", "1");
    } catch {
      // ignore storage errors
    }
  }, []);

  const refreshSarvamKeyStatus = useCallback(async () => {
    try {
      const status = await getSarvamKeyStatus();
      setHasSarvamKey(status.configured);
      if (status.configured) setShowKeyReminder(false);
    } catch {
      // keep existing status on transient error
    }
  }, []);

  const clearClientSessionState = useCallback(() => {
    loadSeqRef.current += 1;
    audioEngine.clearScheduledCues();
    audioEngine.stopAmbience();
    audioEngine.setDucking(false);
    clearDebatePassageSeed();
    clearUserSessionPrefs();
    // Switch storage scope to "anon" BEFORE clearing in-memory state so we don't
    // overwrite the signed-out user's saved glossary/preferences in localStorage.
    setVoicePrefsStorageScope("anon");
    setReaderPrefsStorageScope("anon");
    queryClient.clear();
    setActiveStorageUser(null);
    setJournalStorageUser(null);
    setUser(null);
    setBooks([]);
    setJournalEntries([]);
    setJournalSyncError("");
    setLastBook("");
    setHasSarvamKey(null);
    setShowKeyReminder(false);
  }, []);

  useEffect(() => {
    const update = () => {
      setRoute(location.hash);
      window.scrollTo({ top: 0 });
    };
    window.addEventListener("hashchange", update);
    return () => window.removeEventListener("hashchange", update);
  }, []);

  const loadWorkspaceData = useCallback(
    async (activeUser: AuthUser | null, knownHealth?: HealthResponse) => {
      const seq = ++loadSeqRef.current;
      setLoading(true);
      setError("");
      setActiveStorageUser(activeUser?.id ?? null);
      setJournalStorageUser(activeUser?.id ?? null);
      const scope = activeUser?.id ?? "anon";
      setVoicePrefsStorageScope(scope);
      setReaderPrefsStorageScope(scope);
      setJournalEntries(listJournal());

      try {
        const nextBooks = await request<Book[]>("/api/books");
        if (loadSeqRef.current !== seq) return;
        setBooks(nextBooks);
        void cacheBooksOffline(nextBooks).catch(() => {});
        const nextHealth = knownHealth ?? (await request<HealthResponse>("/api/health"));
        if (loadSeqRef.current !== seq) return;
        setHealth(nextHealth);
        if (nextHealth.mode === "live") {
          void getSarvamKeyStatus()
            .then((status) => {
              if (loadSeqRef.current === seq) {
                setHasSarvamKey(status.configured);
                if (status.configured) setShowKeyReminder(false);
              }
            })
            .catch(() => {});
        }
        if (nextHealth.dbReady) {
          try {
            const remote = await getJournalRemote();
            if (loadSeqRef.current !== seq) return;
            if (remote.persistent) {
              const local = listJournal();
              const syncState = readJournalSyncState();
              const { entries: mergedEntries, pendingUpserts, pendingDeletes } =
                mergeRemoteAndLocalJournal(remote.entries, local, syncState);
              const sorted = replaceJournalCache(mergedEntries);
              setJournalEntries(sorted);

              let failed = false;
              for (const id of pendingDeletes) {
                try {
                  await deleteJournalRemote(id);
                  clearJournalDeleted(id);
                } catch (err) {
                  if (err instanceof ApiError && err.status === 404) {
                    clearJournalDeleted(id);
                  } else {
                    failed = true;
                  }
                }
              }
              for (const entry of pendingUpserts) {
                try {
                  await saveJournalRemote(entry);
                  clearJournalDirty(entry.id);
                } catch {
                  markJournalDirty(entry.id);
                  failed = true;
                }
              }
              if (loadSeqRef.current === seq) {
                setJournalSyncError(
                  failed
                    ? "Some journal changes are saved on this device only and couldn't sync to the cloud yet."
                    : ""
                );
              }
            }
          } catch {
            // Keep local journal entries visible if remote sync fails temporarily.
            if (loadSeqRef.current === seq) {
              setJournalSyncError(
                "Could not reach cloud journal sync. Showing entries saved on this device."
              );
            }
          }
        }
      } catch (err) {
        if (loadSeqRef.current !== seq) return;
        if (err instanceof Error && "status" in err && (err as { status?: number }).status === 401) {
          clearClientSessionState();
          location.hash = "/login";
          return;
        }
        setError(err instanceof Error ? err.message : "Unable to load the library.");
      } finally {
        if (loadSeqRef.current === seq) setLoading(false);
      }
    },
    [clearClientSessionState]
  );

  useEffect(() => {
    let active = true;
    async function bootstrap() {
      try {
        const [nextHealth, me] = await Promise.all([
          request<HealthResponse>("/api/health"),
          getAuthMe(),
        ]);
        if (!active) return;
        setHealth(nextHealth);
        setAuthEnabled(me.authEnabled);
        if (me.authEnabled && !me.authenticated) {
          clearClientSessionState();
          setLoading(false);
          if (location.hash && location.hash !== "#/register" && location.hash !== "#/login") {
            pendingRouteRef.current = location.hash;
          }
          if (location.hash !== "#/register" && location.hash !== "#/login") {
            location.hash = "/login";
          }
          return;
        }
        setUser(me.user);
        await loadWorkspaceData(me.user, nextHealth);
      } catch (err) {
        if (!active) return;
        setError(err instanceof Error ? err.message : "Unable to connect to Shruti.");
        setLoading(false);
      } finally {
        if (active) setAuthChecked(true);
      }
    }
    void bootstrap();
    return () => {
      active = false;
    };
  }, [clearClientSessionState, loadWorkspaceData]);

  async function handleAuthenticated(nextUser: AuthUser) {
    setUser(nextUser);
    setAuthEnabled(true);
    setAuthChecked(true);
    const nextHash = pendingRouteRef.current || "#/library";
    pendingRouteRef.current = null;
    location.hash = nextHash.startsWith("#") ? nextHash.slice(1) : nextHash;
    await loadWorkspaceData(nextUser, health);
  }

  async function handleLogout() {
    if (signingOut) return;
    setSigningOut(true);
    try {
      await logoutUser();
    } catch {
      // Proceed with local cleanup even if upstream logout fails.
    } finally {
      clearClientSessionState();
      setSigningOut(false);
      location.hash = "/login";
    }
  }

  const isLogin = route === "#/login";
  const isRegister = route === "#/register";
  const isProfile = route === "#/profile";
  const prevIsProfileRef = useRef(isProfile);
  useEffect(() => {
    if (prevIsProfileRef.current && !isProfile && user) {
      void refreshSarvamKeyStatus();
    }
    prevIsProfileRef.current = isProfile;
  }, [isProfile, user, refreshSarvamKeyStatus]);
  const showAuthScreen = authChecked && authEnabled && !user;
  useEffect(() => {
    const onGlobalKey = (event: KeyboardEvent) => {
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === "k") {
        event.preventDefault();
        setPaletteOpen((prev) => !prev);
        return;
      }
      const target = event.target as HTMLElement | null;
      const inEditable =
        target &&
        (["INPUT", "TEXTAREA", "SELECT"].includes(target.tagName) || target.isContentEditable);
      if (!inEditable && event.key === "?" && !event.metaKey && !event.ctrlKey && !event.altKey) {
        event.preventDefault();
        setShortcutsOpen((prev) => !prev);
      }
    };
    window.addEventListener("keydown", onGlobalKey);
    return () => window.removeEventListener("keydown", onGlobalKey);
  }, []);

  const isStory = route.startsWith("#/story/");
  const isRead = route === "#/read" || route.startsWith("#/read/");
  const isDebate = route.startsWith("#/debate/");
  const isJournal = route === "#/journal";
  const isFlashcards = route === "#/flashcards";
  const isGraph = route === "#/graph";
  const isLibrary =
    !isStory &&
    !isRead &&
    !isDebate &&
    !isJournal &&
    !isFlashcards &&
    !isGraph &&
    !isProfile &&
    !isLogin &&
    !isRegister;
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
    maybeShowKeyReminder();
    location.hash = "/debate/" + encodeURIComponent(selectedBook.id);
    window.scrollTo({ top: 0 });
  }

  function startStory(selectedBook: Book) {
    setLastBook(selectedBook.id);
    maybeShowKeyReminder();
    location.hash = "/story/" + encodeURIComponent(selectedBook.id);
  }

  function startRead(selectedBook: Book) {
    setLastBook(selectedBook.id);
    maybeShowKeyReminder();
    location.hash = "/read/" + encodeURIComponent(selectedBook.id);
    window.scrollTo({ top: 0 });
  }

  async function handleDeleteBook(target: Book) {
    const encodedId = encodeURIComponent(target.id);
    await request<{ deleted: true; id: string }>(`/api/books/${encodedId}`, {
      method: "DELETE",
    });
    setBooks((previous) => previous.filter((item) => item.id !== target.id));
    if (lastBook === target.id) setLastBook("");
    if (bookId === target.id && (isDebate || isRead || isStory)) {
      location.hash = "/library";
    }
  }

  function handleSaveJournal(payload: {
    book: Book;
    messages: Message[];
    mode: "demo" | "live";
    recapNote?: string;
    citations?: JournalCitationSummary[];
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
      ...(payload.citations?.length ? { citations: payload.citations } : {}),
    });
    setJournalEntries(entries);
    if (health?.dbReady) {
      markJournalDirty(entry.id);
      void saveJournalRemote(entry)
        .then(() => {
          clearJournalDirty(entry.id);
          setJournalSyncError("");
        })
        .catch(() => {
          setJournalSyncError(
            "Saved on this device, but cloud sync failed. Changes will retry when online."
          );
        });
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
          <a className="brand" href="/" aria-label="Shruti home">
            <span className="brand-mark" aria-hidden="true">
              <BookOpen size={20} strokeWidth={1.65} />
            </span>
            <span className="brand-word">Shruti</span>
          </a>

          {!showAuthScreen && (
            <nav className="main-nav" aria-label="Main navigation">
              <a href="/"><House size={15} aria-hidden="true" /> Home</a>
              <a
                className={isLibrary ? "active" : ""}
                aria-current={isLibrary ? "page" : undefined}
                href="#/library"
              >
                <LibraryBig size={15} aria-hidden="true" /> Library
              </a>
              <a
                className={isRead || isStory ? "active" : ""}
                aria-current={isRead || isStory ? "page" : undefined}
                href={lastBook ? "#/read/" + encodeURIComponent(lastBook) : "#/read/"}
              >
                <BookOpenText size={15} aria-hidden="true" /> Read
              </a>
              <a
                className={isDebate ? "active" : ""}
                aria-current={isDebate ? "page" : undefined}
                href={lastBook ? "#/debate/" + encodeURIComponent(lastBook) : "#/debate/"}
              >
                <MessagesSquare size={15} aria-hidden="true" /> Debate
              </a>
              <a
                className={isJournal ? "active" : ""}
                aria-current={isJournal ? "page" : undefined}
                href="#/journal"
              >
                <NotebookPen size={15} aria-hidden="true" /> Journal
                {journalEntries.length > 0 && (
                  <span className="nav-count" aria-label={`${journalEntries.length} saved debates`}>
                    {journalEntries.length}
                  </span>
                )}
              </a>
              <a
                className={isFlashcards ? "active" : ""}
                aria-current={isFlashcards ? "page" : undefined}
                href="#/flashcards"
              >
                <Layers size={15} aria-hidden="true" /> Cards
              </a>
              <a
                className={isGraph ? "active" : ""}
                aria-current={isGraph ? "page" : undefined}
                href="#/graph"
              >
                <GitBranch size={15} aria-hidden="true" /> Graph
              </a>
            </nav>
          )}

          <div className="header-status">
            {!showAuthScreen && (
              <>
                <button
                  type="button"
                  className="header-theme-btn"
                  aria-label="Open command palette (Ctrl+K)"
                  title="Quick search & commands (Ctrl+K)"
                  onClick={() => setPaletteOpen(true)}
                >
                  <Search size={15} strokeWidth={1.8} aria-hidden="true" />
                  <span className="header-theme-label">⌘K</span>
                </button>
                <ThemeSwitcher compact />
              </>
            )}
            {health && !showAuthScreen && (
              <span
                className={`mode-badge ${health.mode}`}
                title={
                  health.mode === "live"
                    ? "Connected to live Sarvam AI model"
                    : "Running scripted demo replies with no credits used"
                }
              >
                <Radio size={13} aria-hidden="true" />
                {health.mode === "live" ? "Live AI" : "Demo mode"}
              </span>
            )}
            {user && (
              <a
                className="header-profile"
                href="#/profile"
                aria-label={`Open profile for @${user.username}`}
                aria-current={isProfile ? "page" : undefined}
                title={`@${user.username} — Profile & settings`}
              >
                <span className="header-bookplate" aria-hidden="true">
                  {(user.username[0] || "R").toUpperCase()}
                </span>
                <span className="header-profile-label">Profile</span>
              </a>
            )}
            {showAuthScreen && (
              <a className="auth-logout-btn" href="/">
                Back to home
              </a>
            )}
          </div>
        </div>
      </header>

      {isOffline && (
        <div className="app-offline-banner" role="status" aria-live="polite">
          You’re offline. Local reading still works, and changes may not sync until you reconnect.
        </div>
      )}
      <div id="main-content" className="app-main" tabIndex={-1} data-route={route}>
        {loading || !authChecked ? (
          <div className="loading-state" role="status">
            <div className="loading-book-pulse" aria-hidden="true">
              <BookOpen size={30} strokeWidth={1.5} />
            </div>
            <p>Opening Shruti…</p>
          </div>
        ) : showAuthScreen ? (
          <AuthPage
            mode={isRegister ? "register" : "login"}
            onSwitchMode={(next) => {
              location.hash = next === "register" ? "/register" : "/login";
            }}
            onAuthenticated={(nextUser) => void handleAuthenticated(nextUser)}
          />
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
        ) : isProfile && user ? (
          <ProfilePage
            user={user}
            books={books}
            onUserUpdated={(updated) => setUser(updated)}
            onLogout={() => void handleLogout()}
            signingOut={signingOut}
          />
        ) : isFlashcards ? (
          <Suspense
            fallback={
              <div className="loading-state" role="status">
                <p>Loading flashcards…</p>
              </div>
            }
          >
            <FlashcardsView books={books} ownerScope={user?.id ?? "anon"} />
          </Suspense>
        ) : isGraph ? (
          <Suspense
            fallback={
              <div className="loading-state" role="status">
                <p>Loading knowledge graph…</p>
              </div>
            }
          >
            <KnowledgeGraphView books={books} journalEntries={journalEntries} onSelectBook={startStory} />
          </Suspense>
        ) : isJournal ? (
          <Journal
            entries={journalEntries}
            books={books}
            health={health}
            syncError={journalSyncError}
            onRetrySync={() => void flushPendingJournalSync()}
            onUpdateNote={(id, note) => {
              const updated = updateJournalNote(id, note);
              setJournalEntries(updated);
              if (health?.dbReady) {
                markJournalDirty(id);
                void updateJournalNoteRemote(id, note)
                  .then(() => {
                    clearJournalDirty(id);
                    setJournalSyncError("");
                  })
                  .catch(() => {
                    setJournalSyncError(
                      "Note saved on this device, but cloud sync failed. It will retry when online."
                    );
                  });
              }
            }}
            onDelete={(id) => {
              setJournalEntries(deleteJournalEntry(id));
              clearJournalDirty(id);
              if (health?.dbReady) {
                markJournalDeleted(id);
                void deleteJournalRemote(id)
                  .then(() => {
                    clearJournalDeleted(id);
                    setJournalSyncError("");
                  })
                  .catch((err) => {
                    if (err instanceof ApiError && err.status === 404) {
                      clearJournalDeleted(id);
                    } else {
                      setJournalSyncError(
                        "Removed on this device, but cloud delete failed. It will retry when online."
                      );
                    }
                  });
              }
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
        ) : (
          <Library
            books={books}
            onUploaded={(uploaded) => setBooks((previous) => [uploaded, ...previous])}
            onUpdated={(updated) =>
              setBooks((previous) => previous.map((book) => book.id === updated.id ? updated : book))
            }
            onDeleted={handleDeleteBook}
            onStart={startStory}
          />
        )}
      </div>
      {showKeyReminder && !showAuthScreen && !isProfile && (
        <aside className="app-key-toast" role="status" aria-label="Sarvam API key reminder">
          <KeyRound size={16} aria-hidden="true" />
          <p>
            <strong>No Sarvam API key added yet.</strong> Add your key in{" "}
            <a href="#/profile" onClick={() => setShowKeyReminder(false)}>
              Profile
            </a>{" "}
            for live AI narration, translation, and voice debates (browser narration still works).
          </p>
          <button type="button" aria-label="Dismiss reminder" onClick={dismissKeyReminder}>
            <X size={15} />
          </button>
        </aside>
      )}
      <CommandPalette
        open={paletteOpen}
        books={books}
        onClose={() => setPaletteOpen(false)}
        onNavigate={(hash) => {
          location.hash = hash;
        }}
        onOpenBook={startStory}
        onDebateBook={start}
        onOpenShortcuts={() => setShortcutsOpen(true)}
      />
      <KeyboardShortcutsModal open={shortcutsOpen} onClose={() => setShortcutsOpen(false)} />
    </div>
  );
}

createRoot(document.getElementById("root")!).render(
  <ErrorBoundary>
    <QueryClientProvider client={queryClient}>
      <App />
    </QueryClientProvider>
  </ErrorBoundary>
);
