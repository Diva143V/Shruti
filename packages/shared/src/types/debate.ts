import type { BookEvidenceRecord, BookReferenceLink, SourcePassage } from "./books.js";
import type { GroupMemoryItem, MemoryMode, ReaderMemory } from "./memory.js";
import type { Message, VoiceSettings } from "./voice.js";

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

export interface SpokenSegment {
  segmentId: string;
  text: string;
  evidenceIds?: string[];
}

export type SocraticPersonaId =
  | "balanced"
  | "gentle_tutor"
  | "sharp_professor"
  | "devils_advocate"
  | "cross_examiner"
  | "historical_author"
  | "code_switched_friend";

export interface SocraticPersonaOption {
  id: SocraticPersonaId;
  label: string;
  description: string;
  directive: string;
}

export const SOCRATIC_PERSONAS: readonly SocraticPersonaOption[] = [
  {
    id: "balanced",
    label: "Balanced Partner",
    description: "Warm, rigorous Socratic debate anchored in the text.",
    directive: "",
  },
  {
    id: "gentle_tutor",
    label: "Gentle Tutor",
    description: "Patient, encouraging guidance that unpacks ideas step by step.",
    directive:
      "Persona: Gentle Tutor. Break difficult concepts into clear everyday language, ask accessible step-by-step questions, and keep tone calm and encouraging without flattery.",
  },
  {
    id: "sharp_professor",
    label: "Sharp Professor",
    description: "Seminar-level precision focusing on definitions and structure.",
    directive:
      "Persona: Sharp Professor. Probe hidden premises, demand exact definitions, test logical coherence, and maintain crisp seminar-level rigor.",
  },
  {
    id: "devils_advocate",
    label: "Devil's Advocate",
    description: "Stress-tests your strongest view with tough counterexamples.",
    directive:
      "Persona: Devil's Advocate. Steelman the reader's thesis first, then raise the most compelling principled objection or edge-case counterexample grounded in the book.",
  },
  {
    id: "cross_examiner",
    label: "Cross-Examiner",
    description: "Tight, focused questions exposing contradictions and trade-offs.",
    directive:
      "Persona: Cross-Examiner. Keep responses taut and laser-focused on a single tension, contradiction, or cost the reader has not yet addressed.",
  },
  {
    id: "historical_author",
    label: "Historical Author",
    description: "Debates from the book's intellectual frame and era.",
    directive:
      "Persona: Historical Author perspective. Reason faithfully from the book's stated philosophical frame and period assumptions without claiming to be a living person or inventing unrecorded quotes.",
  },
  {
    id: "code_switched_friend",
    label: "Code-Switched Friend",
    description: "Conversational Hinglish/accessible phrasing for casual mastery.",
    directive:
      "Persona: Code-Switched Friend. Keep the reasoning sharp and text-grounded while using relaxed, conversational phrasing (light Hinglish allowed when natural) with zero slang clutter.",
  },
];

export interface SmartActionChip {
  id: string;
  label: string;
  prompt: string;
}

export const SMART_ACTION_CHIPS: readonly SmartActionChip[] = [
  { id: "steelman", label: "Steelman my view", prompt: "Steelman my strongest argument first, then test its weakest assumption." },
  { id: "counterexample", label: "Counterexample", prompt: "Give me the sharpest concrete counterexample to my position." },
  { id: "cite", label: "Cite the page", prompt: "Which exact passage or claim in the text supports or challenges this?" },
  { id: "simplify", label: "Simplify", prompt: "Explain this core idea in plain, beginner-friendly language and ask one simple check question." },
  { id: "connect", label: "Connect books", prompt: "How does this thesis collide with or reinforce a closely related thinker or book?" },
  { id: "hinglish", label: "Switch to Hinglish", prompt: "Let's continue this exact debate in natural conversational Hinglish." },
];

export interface DebateRequest {
  bookId: string;
  messages: Message[];
  interruptedSegment?: SpokenSegment;
  useMemory?: boolean;
  groupCode?: string;
  customPrompt?: string;
  persona?: SocraticPersonaId;
}

export interface DebateResponse {
  message: Message;
  mode: "demo" | "live";
  sources: SourcePassage[];
  grounding?: CitationCheck;
  recalledMemories?: ReaderMemory[];
  groupMemories?: GroupMemoryItem[];
  verseRefs?: BookReferenceLink[];
}

export interface HealthResponse {
  status: "ok";
  mode: "demo" | "live";
  voiceReady: boolean;
  memoryMode?: MemoryMode;
  dbReady?: boolean;
  authEnabled?: boolean;
}

export interface JournalCitationSummary {
  messageIndex: number;
  status?: GroundingStatus;
  verifiedPages?: number[];
  verseLoci?: string[];
}

export interface JournalEntry {
  id: string;
  bookId: string;
  bookTitle: string;
  bookAuthor: string;
  bookGenre: string;
  thesis: string;
  savedAt: string;
  updatedAt?: string;
  mode: "demo" | "live";
  turnCount: number;
  messages: Message[];
  recapNote?: string;
  citations?: JournalCitationSummary[];
}

export interface DigestRequest {
  bookId: string;
  groupCode?: string;
  customPrompt?: string;
}

export interface DigestResponse {
  bookId: string;
  mode: "demo" | "live";
  script: string;
  segments: SpokenSegment[];
  sources: SourcePassage[];
  grounding?: CitationCheck;
  cached?: boolean;
}

export interface RecapRequest {
  bookId: string;
  messages: Message[];
}

export interface RecapResponse {
  readerPosition: string;
  strongestCounterargument: string;
  openQuestion: string;
  mode: "demo" | "live";
}

export interface DebatePassageSeed {
  bookId: string;
  label: string;
  text: string;
  source: "original" | "translated";
}

export type { BookEvidenceRecord, Message, VoiceSettings };
