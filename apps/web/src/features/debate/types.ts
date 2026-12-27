import type {
  Book,
  BookReferenceLink,
  CitationCheck,
  DebatePassageSeed,
  GroupMemoryItem,
  HealthResponse,
  JournalCitationSummary,
  JournalEntry,
  Message,
  ReaderMemory,
  SourcePassage,
} from "@book-tale/shared";

export interface Turn extends Message {
  sources?: SourcePassage[];
  grounding?: CitationCheck;
  recalledMemories?: ReaderMemory[];
  groupMemories?: GroupMemoryItem[];
  verseRefs?: BookReferenceLink[];
}

export const MAX_MESSAGES = 24;
export const MAX_TURNS = MAX_MESSAGES / 2;

export interface DebateProps {
  book: Book;
  books: Book[];
  health?: HealthResponse;
  onSelect: (book: Book) => void;
  onEnd: () => void;
  onDeleteBook: (book: Book) => Promise<void>;
  onSaveJournal: (payload: {
    book: Book;
    messages: Message[];
    mode: "demo" | "live";
    recapNote?: string;
    citations?: JournalCitationSummary[];
  }) => JournalEntry;
}

export function getStarterPrompts(book: Book): string[] {
  if (book.source === "upload") {
    return [
      "What is the strongest argument in this PDF, and where might it fall short?",
      "Challenge the author’s core assumption using a real-world counterexample.",
      "Which passage in this book deserves the most skepticism?",
    ];
  }
  if (book.genre === "Philosophy") {
    return [
      `I disagree with this idea from ${book.title} — isn’t it unrealistic in everyday life?`,
      "What modern situation would break this argument completely?",
      "What is the strongest counterargument a critic would raise against this thesis?",
    ];
  }
  if (
    book.genre === "Novels" ||
    book.genre === "Thriller & Suspense" ||
    book.genre === "Action & Sci-Fi" ||
    book.genre === "Romance" ||
    book.genre === "Mystery & Satire"
  ) {
    return [
      `Was the main conflict in ${book.title} really avoidable, or does the author make it seem too simple?`,
      "Which character’s decision do you think is hardest to defend?",
      "Does this theme still hold up in today’s world, or has society outgrown it?",
    ];
  }
  return [
    `This sounds ideal in ${book.title}, but who gets left out of that vision?`,
    "What concrete tradeoff does the author gloss over here?",
    "Would this argument convince someone with fewer privileges or more responsibilities?",
  ];
}

export function passageDraft(seed: DebatePassageSeed): string {
  const quote = seed.text.length > 600 ? `${seed.text.slice(0, 600).trimEnd()}…` : seed.text;
  return `Regarding this passage (${seed.label}):\n\n"${quote}"\n\n`;
}
