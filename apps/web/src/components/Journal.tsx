import { useMemo, useState } from "react";
import {
  ArrowRight,
  Bookmark,
  Check,
  ChevronDown,
  ChevronUp,
  Copy,
  Search,
  Trash2,
  X,
} from "lucide-react";
import type { Book, JournalEntry } from "@book-tale/shared";
import { BookCover } from "./BookCover";
import { formatEntryMarkdown } from "../journal";

export function Journal({
  entries,
  books,
  onUpdateNote,
  onDelete,
  onStartBook,
}: {
  entries: JournalEntry[];
  books: Book[];
  onUpdateNote: (id: string, note: string) => void;
  onDelete: (id: string) => void;
  onStartBook: (book: Book) => void;
}) {
  const [query, setQuery] = useState("");
  const [expandedId, setExpandedId] = useState<string | null>(entries[0]?.id ?? null);
  const [editingNoteId, setEditingNoteId] = useState<string | null>(null);
  const [draftNote, setDraftNote] = useState("");
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);

  const filtered = useMemo(() => {
    const q = query.toLowerCase().trim();
    if (!q) return entries;
    return entries.filter((entry) =>
      `${entry.bookTitle} ${entry.bookAuthor} ${entry.recapNote ?? ""} ${entry.thesis}`
        .toLowerCase()
        .includes(q)
    );
  }, [entries, query]);

  async function handleCopyMarkdown(entry: JournalEntry) {
    try {
      await navigator.clipboard.writeText(formatEntryMarkdown(entry));
      setCopiedId(entry.id);
      window.setTimeout(() => {
        setCopiedId((current) => (current === entry.id ? null : current));
      }, 1800);
    } catch {
      // Clipboard may be unavailable.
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

  return (
    <main className="journal-page">
      <section className="journal-hero">
        <div>
          <span className="eyebrow">
            <Bookmark size={13} /> Stored privately in your browser
          </span>
          <h1>Debate Journal</h1>
          <p>
            Saved conversations and personal takeaways stay on this device in{" "}
            <code>localStorage</code> — no account or cloud database required.
          </p>
        </div>
        {entries.length > 0 && (
          <div className="search-box journal-search">
            <Search size={17} />
            <input
              id="journal-search"
              name="journalSearch"
              aria-label="Search journal entries"
              placeholder="Search book or takeaway…"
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
        )}
      </section>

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
                    {entry.messages.map((message, index) => (
                      <div key={index} className={`journal-msg ${message.role}`}>
                        <strong>{message.role === "user" ? "You" : "AI debate partner"}</strong>
                        <p>{message.content}</p>
                      </div>
                    ))}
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
