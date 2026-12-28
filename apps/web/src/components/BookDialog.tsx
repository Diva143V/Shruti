import { useEffect, useRef, useState } from "react";
import { ArrowRight, BookOpen, ExternalLink, FileText, FolderInput, GitFork, Info, Trash2, X } from "lucide-react";
import type { Book } from "@book-tale/shared";
import { BookCover } from "./BookCover";

export function BookDialog({
  book,
  books = [],
  onClose,
  onStart,
  onDelete,
  onOrganize,
  inDebate = false,
}: {
  book: Book;
  books?: Book[];
  onClose: () => void;
  onStart: (book: Book) => void;
  onDelete?: (book: Book) => Promise<void> | void;
  onOrganize?: (book: Book) => void;
  inDebate?: boolean;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [confirmingDelete, setConfirmingDelete] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [deleteError, setDeleteError] = useState("");

  useEffect(() => {
    const el = dialog.current;
    if (el && !el.open) {
      el.showModal();
    }
  }, []);

  const connected = (book.connections ?? [])
    .map((conn) => {
      const target = books.find((item) => item.id === conn.bookId);
      return target ? { book: target, theme: conn.theme } : null;
    })
    .filter((item): item is { book: Book; theme: string } => item !== null);

  async function handleConfirmDelete() {
    if (!onDelete || deleting) return;
    setDeleting(true);
    setDeleteError("");
    try {
      await onDelete(book);
      onClose();
    } catch (err) {
      setDeleteError(err instanceof Error ? err.message : "Could not delete this book.");
      setDeleting(false);
    }
  }

  return (
    <dialog
      ref={dialog}
      className="book-dialog"
      aria-labelledby="book-dialog-title"
      onCancel={onClose}
      onKeyDown={(event) => {
        if (event.key === "Escape") onClose();
      }}
      onClick={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
    >
      <button
        type="button"
        className="icon-button dialog-close"
        onClick={onClose}
        aria-label="Close book details"
      >
        <X size={20} />
      </button>

      <div className="book-detail">
        <div className="book-detail-cover">
          <BookCover book={book} />
        </div>

        <div className="book-detail-body">
          <div className="meta-pills">
            <span className="pill pill-genre">
              {book.source === "upload" ? <FileText size={13} /> : <BookOpen size={13} />}
              {book.genre}
            </span>
            {book.pageCount && (
              <span className="pill pill-muted">{book.pageCount} pages</span>
            )}
            {book.templateSource === "auto" && (
              <span className="template-source-pill">Drafted from your PDF</span>
            )}
            {book.collection === "sacred" && (
              <span className="pill pill-visvarupa">Viśvarūpa · CC BY 4.0</span>
            )}
          </div>

          <h2 id="book-dialog-title">{book.title}</h2>
          <p className="book-detail-author">{book.author}</p>

          <div className="dialog-thesis-box">
            <span className="eyebrow">
              {book.source === "upload"
                ? "How this debate works"
                : book.genre === "Novels"
                  ? "A theme to challenge"
                  : "Core thesis to debate"}
            </span>
            <p>{book.thesis}</p>
          </div>

          <p className="context-note">
            <Info size={15} />
            <span>{book.reference}</span>
          </p>

          {book.collection === "sacred" && book.evidence && book.evidence.some((ev) => ev.url) && (
            <div className="connected-section">
              <span className="eyebrow connected-eyebrow">
                <BookOpen size={12} /> Verified verse loci
              </span>
              <div className="verse-chip-row dialog-verse-row">
                {book.evidence
                  .filter((ev) => ev.url && ev.url.startsWith("https://visvarupa.pages.dev/"))
                  .map((ev) => (
                    <a
                      key={ev.id}
                      href={ev.url}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="verse-chip"
                      title={ev.paraphrase}
                    >
                      <span>{ev.section}</span>
                      <ExternalLink size={11} aria-hidden="true" />
                    </a>
                  ))}
              </div>
            </div>
          )}

          {connected.length > 0 && (
            <div className="connected-section">
              <span className="eyebrow connected-eyebrow">
                <GitFork size={12} /> Connected ideas
              </span>
              <div className="connected-grid">
                {connected.map(({ book: related, theme }) => (
                  <button
                    type="button"
                    key={related.id}
                    className="connected-card"
                    onClick={() => {
                      onClose();
                      onStart(related);
                    }}
                  >
                    <strong>{related.title}</strong>
                    <small>{theme}</small>
                  </button>
                ))}
              </div>
            </div>
          )}

          {deleteError && (
            <p className="error-banner dialog-delete-error" role="alert">
              {deleteError}
            </p>
          )}

          <div className="dialog-actions">
            {inDebate ? (
              <button type="button" className="primary" onClick={onClose}>
                Return to debate
              </button>
            ) : (
              <>
                <button
                  type="button"
                  className="primary"
                  onClick={() => onStart(book)}
                >
                  Read or listen <ArrowRight size={17} />
                </button>
                <a
                  className="outline"
                  href={`#/read/${encodeURIComponent(book.id)}`}
                  onClick={onClose}
                >
                  <BookOpen size={16} /> Read &amp; narrate
                </a>
                <button type="button" className="ghost" onClick={onClose}>
                  Keep browsing
                </button>
              </>
            )}

            {onOrganize && (
              <button type="button" className="outline btn-sm" disabled={deleting} onClick={() => onOrganize(book)}>
                <FolderInput size={15} aria-hidden="true" /> Move to section
              </button>
            )}
            {book.source === "upload" && onDelete && (
              <div className="dialog-delete-slot">
                {confirmingDelete ? (
                  <div className="inline-confirm">
                    <button
                      type="button"
                      className="danger-btn btn-sm"
                      disabled={deleting}
                      onClick={() => void handleConfirmDelete()}
                    >
                      {deleting ? "Deleting…" : "Confirm delete"}
                    </button>
                    <button
                      type="button"
                      className="ghost btn-sm"
                      disabled={deleting}
                      onClick={() => setConfirmingDelete(false)}
                    >
                      Cancel
                    </button>
                  </div>
                ) : (
                  <button
                    type="button"
                    className="ghost btn-sm delete-book-btn"
                    onClick={() => setConfirmingDelete(true)}
                  >
                    <Trash2 size={14} /> Delete book
                  </button>
                )}
              </div>
            )}
          </div>
        </div>
      </div>
    </dialog>
  );
}
