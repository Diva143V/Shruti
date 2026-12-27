import type { Book } from "@book-tale/shared";
import { useState } from "react";
import "../../components/BookReader.css";
import { CuratedStoryReader } from "./CuratedStoryReader";
import { SacredBookReader } from "./SacredBookReader";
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
  const [showStudyGuide, setShowStudyGuide] = useState(false);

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

  if (book.collection === "sacred" && book.mcpCorpus && !showStudyGuide) {
    return (
      <SacredBookReader
        key={book.id}
        book={book}
        live={live}
        onDebate={onDebate}
        onOpenStudyGuide={() => setShowStudyGuide(true)}
      />
    );
  }

  return <CuratedStoryReader key={book.id} book={book} live={live} onDebate={onDebate} />;
}
