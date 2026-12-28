import { useEffect, useMemo, useRef, useState } from "react";
import {
  ArrowRight,
  Bookmark,
  Brain,
  Check,
  ChevronDown,
  ChevronUp,
  Copy,
  Loader2,
  RefreshCw,
  Search,
  Trash2,
  Users,
  X,
} from "lucide-react";
import type {
  Book,
  GroupMemoryItem,
  HealthResponse,
  JournalCitationSummary,
  JournalEntry,
  MemoryReflectionResponse,
} from "@book-tale/shared";
import {
  ApiError,
  clearMemory,
  getGroupQueue,
  readStoredGroupCode,
  reflectMemory,
  reviewGroupMemory,
  writeStoredGroupCode,
} from "../api";
import { BookCover } from "./BookCover";
import { formatEntryMarkdown } from "../journal";

export function Journal({
  entries,
  books,
  health,
  syncError,
  onRetrySync,
  onUpdateNote,
  onDelete,
  onStartBook,
}: {
  entries: JournalEntry[];
  books: Book[];
  health?: HealthResponse;
  syncError?: string;
  onRetrySync?: () => void;
  onUpdateNote: (id: string, note: string) => void;
  onDelete: (id: string) => void;
  onStartBook: (book: Book) => void;
}) {
  const [query, setQuery] = useState("");
  const [expandedId, setExpandedId] = useState<string | null>(entries[0]?.id ?? null);
  const didInitExpandRef = useRef(false);
  const [editingNoteId, setEditingNoteId] = useState<string | null>(null);
  const [draftNote, setDraftNote] = useState("");
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [copyErrorId, setCopyErrorId] = useState<string | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);

  useEffect(() => {
    if (didInitExpandRef.current || entries.length === 0) return;
    didInitExpandRef.current = true;
    setExpandedId((current) => current ?? entries[0].id);
  }, [entries]);

  // Private memory reflection & clear
  const [reflection, setReflection] = useState<MemoryReflectionResponse | null>(null);
  const [reflectBusy, setReflectBusy] = useState(false);
  const [reflectError, setReflectError] = useState("");
  const [clearConfirm, setClearConfirm] = useState(false);
  const [clearBusy, setClearBusy] = useState(false);
  const [clearStatus, setClearStatus] = useState("");

  // Group review queue
  const curatedBooks = useMemo(() => books.filter((b) => b.source === "sample"), [books]);
  const [groupCode, setGroupCode] = useState(() => readStoredGroupCode());
  const [queueBookId, setQueueBookId] = useState(() => curatedBooks[0]?.id ?? "on-liberty");
  const [queueItems, setQueueItems] = useState<GroupMemoryItem[]>([]);
  const [queueBusy, setQueueBusy] = useState(false);
  const [queueError, setQueueError] = useState("");
  const [reviewingId, setReviewingId] = useState<string | null>(null);
  const [queueLoaded, setQueueLoaded] = useState(false);
  const pollTimerRef = useRef<number | null>(null);

  const memoryEnabled = health?.memoryMode !== "off";

  useEffect(() => {
    return () => {
      if (pollTimerRef.current !== null) window.clearTimeout(pollTimerRef.current);
    };
  }, []);

  const filtered = useMemo(() => {
    const q = query.toLowerCase().trim();
    if (!q) return entries;
    return entries.filter((entry) => {
      const transcript = entry.messages.map((m) => m.content).join(" ");
      return `${entry.bookTitle} ${entry.bookAuthor} ${entry.recapNote ?? ""} ${entry.thesis} ${transcript}`
        .toLowerCase()
        .includes(q);
    });
  }, [entries, query]);

  async function handleReflect() {
    setReflectBusy(true);
    setReflectError("");
    setClearStatus("");
    try {
      const result = await reflectMemory();
      setReflection(result);
    } catch (err) {
      if (err instanceof ApiError && err.status === 409) {
        setReflectError("Memory is still finishing — try again in a moment.");
      } else {
        setReflectError(err instanceof Error ? err.message : "Could not synthesize insights.");
      }
    } finally {
      setReflectBusy(false);
    }
  }

  async function handleClearMemory() {
    setClearBusy(true);
    setReflectError("");
    setClearStatus("");
    try {
      await clearMemory();
      setReflection(null);
      setClearConfirm(false);
      setClearStatus("Private memory bank cleared. Local journal entries were kept.");
    } catch (err) {
      if (err instanceof ApiError && err.status === 409) {
        setReflectError("Wait for pending memory saves to finish before clearing.");
      } else {
        setReflectError(err instanceof Error ? err.message : "Could not clear memory right now.");
      }
    } finally {
      setClearBusy(false);
    }
  }

  async function loadQueue(codeOverride?: string, bookOverride?: string): Promise<GroupMemoryItem[]> {
    const code = (codeOverride ?? groupCode).trim();
    const targetBook = bookOverride ?? queueBookId;
    if (code.length < 4) {
      setQueueError("Type a shared group code (at least 4 letters), like sunday-club.");
      return [];
    }
    setQueueBusy(true);
    setQueueError("");
    try {
      const res = await getGroupQueue(targetBook, code);
      setQueueItems(res.items);
      setQueueLoaded(true);
      return res.items;
    } catch (err) {
      setQueueError(err instanceof Error ? err.message : "Could not check shared ideas.");
      return [];
    } finally {
      setQueueBusy(false);
    }
  }

  function pollUntilSettled(itemId: string, code: string, targetBook: string, attempt = 0) {
    if (attempt >= 15) return;
    if (pollTimerRef.current !== null) window.clearTimeout(pollTimerRef.current);
    pollTimerRef.current = window.setTimeout(async () => {
      const items = await loadQueue(code, targetBook);
      const item = items.find((entry) => entry.id === itemId);
      if (item && item.status === "pending" && item.processing === "pending") {
        pollUntilSettled(itemId, code, targetBook, attempt + 1);
      }
    }, 2000);
  }

  async function handleReview(itemId: string, decision: "approved" | "rejected") {
    const code = groupCode.trim();
    if (code.length < 4) {
      setQueueError("Enter a group invite code (at least 4 characters).");
      return;
    }
    setReviewingId(itemId);
    setQueueError("");
    try {
      const updated = await reviewGroupMemory(queueBookId, {
        inviteCode: code,
        itemId,
        decision,
      });
      const displayItem =
        decision === "approved" && updated.status === "pending"
          ? { ...updated, processing: "pending" as const }
          : updated;
      setQueueItems((prev) => prev.map((item) => (item.id === itemId ? displayItem : item)));
      if (decision === "approved" && updated.status === "pending") {
        pollUntilSettled(itemId, code, queueBookId);
      }
    } catch (err) {
      setQueueError(err instanceof Error ? err.message : "Unable to review nomination.");
    } finally {
      setReviewingId(null);
    }
  }

  async function handleCopyMarkdown(entry: JournalEntry) {
    try {
      await navigator.clipboard.writeText(formatEntryMarkdown(entry));
      setCopyErrorId(null);
      setCopiedId(entry.id);
      window.setTimeout(() => {
        setCopiedId((current) => (current === entry.id ? null : current));
      }, 1800);
    } catch {
      setCopyErrorId(entry.id);
      window.setTimeout(() => {
        setCopyErrorId((current) => (current === entry.id ? null : current));
      }, 2400);
    }
  }

  function startEditing(entry: JournalEntry) {
    setEditingNoteId(entry.id);
    setDraftNote(entry.recapNote ?? "");
  }

  function saveNote(id: string) {
    onUpdateNote(id, draftNote);
    setEditingNoteId(null);
    setDraftNote("");
  }

  const selectedBookTitle =
    curatedBooks.find((item) => item.id === queueBookId)?.title ?? "this book";

  return (
    <main className="journal-page">
      <section className="journal-hero">
        <div className="journal-hero-copy">
          <h1>Debate Journal</h1>
          <p>Revisit your arguments, notes, and takeaways.</p>
        </div>
        <span className="journal-sync">
          <Bookmark size={15} />{" "}
          {syncError
            ? "Sync pending (saved locally)"
            : health?.dbReady
              ? "Cloud sync enabled"
              : "Saved in this browser"}
        </span>
      </section>
      {syncError && (
        <div className="panel-alert" role="alert" style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: "12px", marginBottom: "16px" }}>
          <span>{syncError}</span>
          {onRetrySync && (
            <button type="button" className="outline btn-sm" onClick={onRetrySync}>
              <RefreshCw size={14} /> Retry sync
            </button>
          )}
        </div>
      )}

      {memoryEnabled && (
        <section className="memory-panels-grid" aria-label="Personal patterns and book club ideas">
          <article className="panel-card reflection-card">
            <div className="panel-card-top">
              <div className="panel-card-eyebrow-row">
                <span className="eyebrow">
                  <Brain size={12} /> Only you
                </span>
                <span className={`pill pill-sm ${health?.memoryMode === "live" ? "pill-live" : "pill-muted"}`}>
                  {health?.memoryMode === "live" ? "Live" : "Demo"}
                </span>
              </div>
              <h2>Your reading patterns</h2>
              <p className="panel-lead">
                Looks across every debate you’ve saved to spot repeating ideas or places where you changed your mind.
              </p>
            </div>

            <div className="panel-card-body">
              {reflectError && (
                <p className="panel-alert" role="alert">
                  {reflectError}
                </p>
              )}
              {clearStatus && (
                <p className="panel-success" role="status">
                  <Check size={14} /> {clearStatus}
                </p>
              )}
              {reflection ? (
                <div className="reflection-result">
                  <p>{reflection.text}</p>
                  <small>
                    From {reflection.memoryCount}{" "}
                    {reflection.memoryCount === 1 ? "saved debate" : "saved debates"}
                  </small>
                </div>
              ) : (
                <div className="panel-empty-callout example-callout">
                  <Brain size={16} strokeWidth={1.6} />
                  <span>
                    <strong>What you’ll see:</strong>{" "}
                    <em>
                      “You defended free speech in On Liberty, yet argued for stricter limits in The Republic.”
                    </em>
                  </span>
                </div>
              )}
            </div>

            <div className="panel-card-footer">
              <button
                type="button"
                className="primary btn-sm"
                disabled={reflectBusy}
                onClick={() => void handleReflect()}
              >
                {reflectBusy ? <Loader2 size={14} className="spin" /> : <Brain size={14} />}
                Summarize my views
              </button>
              {clearConfirm ? (
                <span className="inline-confirm">
                  <button
                    type="button"
                    className="danger-btn btn-sm"
                    disabled={clearBusy}
                    onClick={() => void handleClearMemory()}
                  >
                    {clearBusy ? "Resetting…" : "Yes, reset"}
                  </button>
                  <button
                    type="button"
                    className="ghost btn-sm"
                    onClick={() => setClearConfirm(false)}
                  >
                    Cancel
                  </button>
                </span>
              ) : (
                <button
                  type="button"
                  className="ghost btn-sm panel-muted-action"
                  title="Clears only the AI's summary memory — your saved debates below stay safe"
                  onClick={() => setClearConfirm(true)}
                >
                  <Trash2 size={14} /> Reset AI memory
                </button>
              )}
            </div>
            <small className="panel-reassure">
              Resetting AI memory never deletes your saved debates below.
            </small>
          </article>

          <article className="panel-card group-queue-panel">
            <div className="panel-card-top">
              <div className="panel-card-eyebrow-row">
                <span className="eyebrow">
                  <Users size={12} /> Optional · Book club
                </span>
                <span className="pill pill-sm pill-muted">Approval needed</span>
              </div>
              <h2>Shared ideas with your group</h2>
              <p className="panel-lead">
                Approve arguments from friends before the AI brings them up in group debates.
              </p>
              <p className="club-steps">
                <span>1. Click <strong>Share</strong> in a debate</span>
                <span>→</span>
                <span>2. Approve here</span>
                <span>→</span>
                <span>3. Used by your group</span>
              </p>
            </div>

            <div className="panel-card-body">
              <div className="group-queue-form">
                <label className="panel-field" htmlFor="journal-group-code">
                  <span>Shared group code</span>
                  <input
                    id="journal-group-code"
                    name="journalGroupCode"
                    type="text"
                    maxLength={128}
                    placeholder="e.g. sunday-club"
                    value={groupCode}
                    onChange={(event) => {
                      setGroupCode(event.target.value);
                      setQueueLoaded(false);
                      writeStoredGroupCode(event.target.value);
                    }}
                  />
                </label>
                <label className="panel-field" htmlFor="journal-group-book">
                  <span>Book</span>
                  <select
                    id="journal-group-book"
                    name="journalGroupBook"
                    value={queueBookId}
                    onChange={(event) => {
                      setQueueBookId(event.target.value);
                      setQueueLoaded(false);
                    }}
                  >
                    {curatedBooks.map((item) => (
                      <option key={item.id} value={item.id}>
                        {item.title}
                      </option>
                    ))}
                  </select>
                </label>
              </div>

              {queueError && (
                <p className="panel-alert" role="alert">
                  {queueError}
                </p>
              )}

              {queueItems.length > 0 ? (
                <ul className="group-queue-list">
                  {queueItems.map((item) => {
                    const statusLabel =
                      item.processing === "blocked"
                        ? "Blocked"
                        : item.processing === "failed"
                          ? "Failed"
                          : item.processing === "pending"
                            ? "Saving…"
                            : item.status === "pending"
                              ? "Waiting approval"
                              : item.status;
                    return (
                      <li key={item.id} className="group-queue-item">
                        <div className="group-queue-copy">
                          <span className={`pill pill-sm queue-pill ${item.processing ?? item.status}`}>
                            {statusLabel}
                          </span>
                          <p>{item.distilledArgument}</p>
                          {item.counterQuestion && <small>Question: {item.counterQuestion}</small>}
                        </div>
                        {item.status === "pending" &&
                          item.processing !== "pending" &&
                          item.processing !== "blocked" && (
                            <div className="group-queue-actions">
                              <button
                                type="button"
                                className="primary btn-sm"
                                disabled={reviewingId === item.id}
                                onClick={() => void handleReview(item.id, "approved")}
                              >
                                {item.processing === "failed" ? "Retry" : "Approve"}
                              </button>
                              {item.processing !== "failed" && (
                                <button
                                  type="button"
                                  className="ghost btn-sm"
                                  disabled={reviewingId === item.id}
                                  onClick={() => void handleReview(item.id, "rejected")}
                                >
                                  Skip
                                </button>
                              )}
                            </div>
                          )}
                      </li>
                    );
                  })}
                </ul>
              ) : (
                <div className="panel-empty-callout">
                  <Users size={16} strokeWidth={1.6} />
                  <span>
                    {queueLoaded
                      ? `No shared ideas yet for ${selectedBookTitle}. Open it and click Share to propose the first one.`
                      : "Pick any short word your group shares, choose a book, and click Check shared ideas."}
                  </span>
                </div>
              )}
            </div>

            <div className="panel-card-footer">
              <button
                type="button"
                className="outline btn-sm"
                disabled={queueBusy}
                onClick={() => void loadQueue()}
              >
                {queueBusy ? <Loader2 size={14} className="spin" /> : <RefreshCw size={14} />}
                Check shared ideas
              </button>
            </div>
            <small className="panel-reassure">
              Personal chats stay private — only ideas you approve are shared.
            </small>
          </article>
        </section>
      )}

      {entries.length > 0 && (
        <div className="journal-section-bar">
          <div className="journal-section-title">
            <h2>Saved debates</h2>
            <span className="tab-count">{filtered.length}</span>
          </div>
          <div className="search-box journal-search">
            <Search size={16} />
            <input
              id="journal-search"
              name="journalSearch"
              aria-label="Search journal entries"
              placeholder="Search title, author, or note…"
              value={query}
              onChange={(event) => setQuery(event.target.value)}
            />
            {query && (
              <button
                type="button"
                className="icon-button"
                aria-label="Clear search"
                onClick={() => setQuery("")}
              >
                <X size={15} />
              </button>
            )}
          </div>
        </div>
      )}

      {entries.length === 0 ? (
        <div className="empty-state">
          <div className="empty-state-icon">
            <Bookmark size={28} strokeWidth={1.6} />
          </div>
          <h2>No saved debates yet</h2>
          <p>
            Start a conversation with any classic book or uploaded PDF, then hit{" "}
            <strong>Save</strong> in the reading room to keep your recap here.
          </p>
          <a className="primary" href="#/library">
            Explore the library <ArrowRight size={16} />
          </a>
        </div>
      ) : filtered.length === 0 ? (
        <div className="empty-state">
          <div className="empty-state-icon">
            <Search size={26} strokeWidth={1.6} />
          </div>
          <h2>No journal entries match</h2>
          <p>Try another title, author, or keyword from your notes.</p>
          <button type="button" className="outline" onClick={() => setQuery("")}>
            Clear search
          </button>
        </div>
      ) : (
        <div className="journal-list">
          {filtered.map((entry) => {
            const matchedBook = books.find((b) => b.id === entry.bookId);
            const fallbackBook: Book = matchedBook ?? {
              id: entry.bookId,
              title: entry.bookTitle,
              author: entry.bookAuthor,
              genre: entry.bookGenre,
              thesis: entry.thesis,
              reference: "",
              source: "upload",
            };
            const expanded = expandedId === entry.id;
            const isEditing = editingNoteId === entry.id;
            const isConfirmingDelete = confirmDeleteId === entry.id;

            return (
              <article key={entry.id} className="journal-card">
                <div className="journal-card-head">
                  <div className="journal-cover">
                    <BookCover book={fallbackBook} compact />
                  </div>
                  <div className="journal-head-info">
                    <div className="meta-pills">
                      <span className="pill pill-genre pill-sm">{entry.bookGenre}</span>
                      <span className="pill pill-muted pill-sm">
                        {entry.turnCount} {entry.turnCount === 1 ? "turn" : "turns"}
                      </span>
                      <span className={`pill pill-sm ${entry.mode === "live" ? "pill-live" : "pill-demo"}`}>
                        {entry.mode === "live" ? "Live AI" : "Demo"}
                      </span>
                    </div>
                    <h2>{entry.bookTitle}</h2>
                    <p className="journal-meta-line">
                      {entry.bookAuthor} · Saved{" "}
                      {new Date(entry.savedAt).toLocaleDateString(undefined, {
                        month: "short",
                        day: "numeric",
                        year: "numeric",
                      })}
                    </p>
                  </div>
                  <div className="journal-card-actions">
                    <button
                      type="button"
                      className="outline btn-sm"
                      onClick={() => void handleCopyMarkdown(entry)}
                    >
                      {copiedId === entry.id ? (
                        <>
                          <Check size={14} /> Copied
                        </>
                      ) : copyErrorId === entry.id ? (
                        <>Copy failed</>
                      ) : (
                        <>
                          <Copy size={14} /> Copy MD
                        </>
                      )}
                    </button>
                    {matchedBook && (
                      <button
                        type="button"
                        className="ghost btn-sm"
                        onClick={() => onStartBook(matchedBook)}
                      >
                        Debate again <ArrowRight size={14} />
                      </button>
                    )}
                    {isConfirmingDelete ? (
                      <div className="inline-confirm">
                        <button
                          type="button"
                          className="danger-btn btn-sm"
                          onClick={() => {
                            onDelete(entry.id);
                            setConfirmDeleteId(null);
                          }}
                        >
                          Delete
                        </button>
                        <button
                          type="button"
                          className="ghost btn-sm"
                          onClick={() => setConfirmDeleteId(null)}
                        >
                          Cancel
                        </button>
                      </div>
                    ) : (
                      <button
                        type="button"
                        className="icon-button"
                        aria-label={`Delete journal entry for ${entry.bookTitle}`}
                        onClick={() => setConfirmDeleteId(entry.id)}
                      >
                        <Trash2 size={16} />
                      </button>
                    )}
                  </div>
                </div>

                <div className="journal-note-box">
                  <div className="journal-note-header">
                    <span className="eyebrow">My takeaway</span>
                    {!isEditing && (
                      <button
                        type="button"
                        className="text-button"
                        onClick={() => startEditing(entry)}
                      >
                        {entry.recapNote ? "Edit note" : "Add note"}
                      </button>
                    )}
                  </div>
                  {isEditing ? (
                    <div className="journal-note-editor">
                      <textarea
                        rows={2}
                        placeholder="Summarize what changed your mind or what remains unresolved…"
                        value={draftNote}
                        onChange={(event) => setDraftNote(event.target.value)}
                      />
                      <div className="journal-note-editor-actions">
                        <button
                          type="button"
                          className="primary btn-sm"
                          onClick={() => saveNote(entry.id)}
                        >
                          Save note
                        </button>
                        <button
                          type="button"
                          className="ghost btn-sm"
                          onClick={() => setEditingNoteId(null)}
                        >
                          Cancel
                        </button>
                      </div>
                    </div>
                  ) : (
                    <p className={entry.recapNote ? "journal-note-text" : "journal-note-empty"}>
                      {entry.recapNote || "No reflection note yet. Capture your sharpest takeaway."}
                    </p>
                  )}
                </div>

                <button
                  type="button"
                  className="journal-transcript-toggle"
                  aria-expanded={expanded}
                  onClick={() => setExpandedId(expanded ? null : entry.id)}
                >
                  <span>
                    {expanded ? "Hide transcript" : `View transcript (${entry.messages.length} messages)`}
                  </span>
                  {expanded ? <ChevronUp size={16} /> : <ChevronDown size={16} />}
                </button>

                {expanded && (
                  <div className="journal-transcript">
                    {entry.messages.map((message, index) => {
                      const citation: JournalCitationSummary | undefined = entry.citations?.find(
                        (item) => item.messageIndex === index
                      );
                      return (
                        // biome-ignore lint/suspicious/noArrayIndexKey: transcript messages have no stable ID
                        <div key={index} className={`journal-msg ${message.role}`}>
                          <strong>{message.role === "user" ? "You" : "AI debate partner"}</strong>
                          <p>{message.content}</p>
                          {citation && (citation.status || citation.verifiedPages?.length || citation.verseLoci?.length) ? (
                            <div className="meta-pills" style={{ marginTop: "6px" }}>
                              {citation.status && (
                                <span className="pill pill-muted pill-sm">
                                  {citation.status.replaceAll("_", " ")}
                                </span>
                              )}
                              {citation.verifiedPages && citation.verifiedPages.length > 0 && (
                                <span className="pill pill-genre pill-sm">
                                  Verified p. {citation.verifiedPages.join(", ")}
                                </span>
                              )}
                              {citation.verseLoci && citation.verseLoci.length > 0 && (
                                <span className="pill pill-muted pill-sm">
                                  {citation.verseLoci.join(" · ")}
                                </span>
                              )}
                            </div>
                          ) : null}
                        </div>
                      );
                    })}
                  </div>
                )}
              </article>
            );
          })}
        </div>
      )}
    </main>
  );
}
