import { useEffect, useRef } from "react";
import { ArrowRight, BookOpen, FileText, Info, X } from "lucide-react";
import type { Book } from "@book-tale/shared";
import { BookCover } from "./BookCover";

export function BookDialog({
  book,
  onClose,
  onStart,
  inDebate = false,
}: {
  book: Book;
  onClose: () => void;
  onStart: (book: Book) => void;
  inDebate?: boolean;
}) {
  const dialog = useRef<HTMLDialogElement>(null);

  useEffect(() => {
    const el = dialog.current;
    if (el && !el.open) {
      el.showModal();
    }
  }, []);

  return (
    <dialog
      ref={dialog}
      className="book-dialog"
      aria-labelledby="book-dialog-title"
      onCancel={onClose}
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
              {book.source === "upload" ? (
                <FileText size={13} />
              ) : (
                <BookOpen size={13} />
              )}
              {book.genre}
            </span>
            {book.pageCount && (
              <span className="pill pill-muted">{book.pageCount} pages</span>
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
                  Start a debate <ArrowRight size={17} />
                </button>
                <button type="button" className="ghost" onClick={onClose}>
                  Keep browsing
                </button>
              </>
            )}
          </div>
        </div>
      </div>
    </dialog>
  );
}
