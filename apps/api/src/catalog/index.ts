import type { Book, BookCollection, VisvarupaCorpus } from "@book-tale/shared";
import { BOOK_AUDIO_PROFILES } from "../bookAudioProfiles.js";
import { classicBooks } from "./data/classics.js";
import { modernBooks } from "./data/modern.js";
import { sacredBooks } from "./data/sacred.js";

export const books: Book[] = [...classicBooks, ...modernBooks, ...sacredBooks].map((book) => ({
  ...book,
  ...(BOOK_AUDIO_PROFILES[book.id] ? { audioProfile: BOOK_AUDIO_PROFILES[book.id] } : {}),
}));

const booksById = new Map<string, Book>();
const booksByCollection = new Map<BookCollection, Book[]>();
const booksByGenre = new Map<string, Book[]>();
const booksByCorpus = new Map<VisvarupaCorpus, Book[]>();

for (const book of books) {
  booksById.set(book.id, book);

  if (book.collection) {
    const list = booksByCollection.get(book.collection) ?? [];
    list.push(book);
    booksByCollection.set(book.collection, list);
  }

  const genreKey = book.genre.toLowerCase();
  const genreList = booksByGenre.get(genreKey) ?? [];
  genreList.push(book);
  booksByGenre.set(genreKey, genreList);

  if (book.mcpCorpus) {
    const corpusList = booksByCorpus.get(book.mcpCorpus) ?? [];
    corpusList.push(book);
    booksByCorpus.set(book.mcpCorpus, corpusList);
  }
}

export function getBookById(id: string): Book | undefined {
  return booksById.get(id);
}

export function getBooksByCollection(collection: BookCollection): readonly Book[] {
  return booksByCollection.get(collection) ?? [];
}

export function getBooksByGenre(genre: string): readonly Book[] {
  return booksByGenre.get(genre.toLowerCase()) ?? [];
}

export function getBooksByCorpus(corpus: VisvarupaCorpus): readonly Book[] {
  return booksByCorpus.get(corpus) ?? [];
}

export function getCatalogStats() {
  return {
    total: books.length,
    classic: booksByCollection.get("classics")?.length ?? 0,
    modern: booksByCollection.get("modern")?.length ?? 0,
    sacred: booksByCollection.get("sacred")?.length ?? 0,
    genres: [...booksByGenre.keys()].sort(),
  };
}
