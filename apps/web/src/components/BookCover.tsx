import { BookOpen } from "lucide-react";
import type { Book } from "@book-tale/shared";

const CLOTH_PALETTES = [
  "cloth-forest",
  "cloth-burgundy",
  "cloth-slate",
  "cloth-ochre",
  "cloth-plum",
  "cloth-teal",
] as const;

function getClothPalette(id: string) {
  let hash = 0;
  for (let i = 0; i < id.length; i += 1) {
    hash = (hash * 31 + id.charCodeAt(i)) >>> 0;
  }
  return CLOTH_PALETTES[hash % CLOTH_PALETTES.length];
}

export function BookCover({
  book,
  compact = false,
}: {
  book: Book;
  compact?: boolean;
}) {
  if (book.coverIndex === undefined) {
    const palette = getClothPalette(book.id);
    return (
      <div
        className={`book-cover uploaded-cover ${palette}${compact ? " compact" : ""}`}
        role="img"
        aria-label={`${book.title} uploaded PDF cover`}
      >
        <div className="cloth-frame">
          <BookOpen className="cloth-emblem" size={compact ? 18 : 22} strokeWidth={1.6} />
          {!compact && (
            <>
              <span className="cloth-title">{book.title}</span>
              <span className="cloth-rule" aria-hidden="true" />
              <span className="cloth-author">{book.author}</span>
              <small className="cloth-badge">
                {book.pageCount ? `${book.pageCount} pp` : "PDF"}
              </small>
            </>
          )}
        </div>
      </div>
    );
  }

  return (
    <div
      className="book-cover illustrated-cover"
      role="img"
      aria-label={`${book.title} by ${book.author} cover`}
      style={{
        backgroundImage: "url(/book-covers.png)",
        backgroundSize: "600% 200%",
        backgroundPosition: `${(book.coverIndex % 6) * 20}% ${Math.floor(book.coverIndex / 6) * 100}%`,
      }}
    />
  );
}
