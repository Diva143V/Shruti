import type { Book } from "@book-tale/shared";
import "../../components/BookReader.css";
import { CuratedStoryReader } from "./CuratedStoryReader";
import { UploadedPdfReader } from "./UploadedPdfReader";

export function BookReader({
  book,
  live,
  onDebate,
  onBookUpdated,
}: {
  book: Book;
  live: boolean;
  onDebate: () => void;
  onBookUpdated?: (next: Book) => void;
}) {
  if (book.source === "upload") {
    return (
      <UploadedPdfReader
        key={book.id}
        book={book}
        live={live}
        onDebate={onDebate}
        onBookUpdated={onBookUpdated}
      />
    );
  }
  return <CuratedStoryReader key={book.id} book={book} live={live} onDebate={onDebate} />;
}
