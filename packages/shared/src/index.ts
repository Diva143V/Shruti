export interface BookConnection {
  bookId: string;
  theme: string;
}

export type TemplateSource = "curated" | "auto" | "default";

export interface Book {
  id: string;
  title: string;
  author: string;
  thesis: string;
  reference: string;
  genre: string;
  source: "sample" | "upload";
  coverIndex?: number;
  coverUrl?: string;
  pageCount?: number;
  createdAt?: string;
  connections?: BookConnection[];
  starterPrompts?: string[];
  templateSource?: TemplateSource;
}

export interface Message {
  role: "user" | "assistant";
  content: string;
}

export interface SourcePassage {
  page: number;
  text: string;
}

export type GroundingStatus =
  | "grounded"
  | "unverified_citations"
  | "insufficient_evidence"
  | "no_source_pdf";

export interface CitationCheck {
  citedPages: number[];
  verifiedPages: number[];
  unverifiedPages: number[];
  flaggedQuotes: string[];
  insufficientEvidence: boolean;
  sycophancyFlags: string[];
  status: GroundingStatus;
}

export interface DebateRequest {
  bookId: string;
  messages: Message[];
}

export interface DebateResponse {
  message: Message;
  mode: "demo" | "live";
  sources: SourcePassage[];
  grounding?: CitationCheck;
}

export interface HealthResponse {
  status: "ok";
  mode: "demo" | "live";
  voiceReady: false;
}

export interface JournalEntry {
  id: string;
  bookId: string;
  bookTitle: string;
  bookAuthor: string;
  bookGenre: string;
  thesis: string;
  savedAt: string;
  mode: "demo" | "live";
  turnCount: number;
  messages: Message[];
  recapNote?: string;
}
