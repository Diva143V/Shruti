import { useState } from "react";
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

function getClothPalette(book: Book) {
  const genre = book.genre.toLowerCase();
  if (/thriller|suspense|history|politic|law|sociolog|civic/.test(genre)) return "cloth-plum";
  if (/action|sci-fi|science|tech|math|engineering|physics|computer/.test(genre)) return "cloth-slate";
  if (/romance|novel|fiction|literature|drama/.test(genre)) return "cloth-burgundy";
  if (/mystery|satire|business|econom|psycholog|self|health|finance/.test(genre)) return "cloth-teal";
  if (/philosoph|ethic|stoic|logic/.test(genre)) return "cloth-forest";
  if (/essay|memoir|biography|autobiography|diary|letter/.test(genre)) return "cloth-ochre";

  let hash = 0;
  for (let i = 0; i < book.id.length; i += 1) {
    hash = (hash * 31 + book.id.charCodeAt(i)) >>> 0;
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
  const [imageFailed, setImageFailed] = useState(false);

  if (book.coverIndex === undefined) {
    if (book.coverUrl && !imageFailed) {
      return (
        <div className="book-cover uploaded-cover-img-wrap">
          <img
            className="uploaded-cover-img"
            src={book.coverUrl}
            alt={`${book.title} cover`}
            loading="lazy"
            onError={() => setImageFailed(true)}
          />
        </div>
      );
    }

    const palette = getClothPalette(book);
    return (
      <div
        className={`book-cover uploaded-cover ${palette}${compact ? " compact" : ""}`}
        role="img"
        aria-label={`${book.title} cover`}
      >
        <div className="cloth-frame">
          <BookOpen className="cloth-emblem" size={compact ? 18 : 22} strokeWidth={1.6} />
          {!compact && (
            <>
              <span className="cloth-title">{book.title}</span>
              <span className="cloth-rule" aria-hidden="true" />
              <span className="cloth-author">{book.author}</span>
              <small className="cloth-badge">
                {book.pageCount
                  ? `${book.pageCount} pp`
                  : book.source === "upload"
                    ? "PDF"
                    : book.genre}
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
