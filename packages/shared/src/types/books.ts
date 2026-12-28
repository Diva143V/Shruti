import type { VoiceLanguageCode } from "./voice.js";

export interface BookConnection {
  bookId: string;
  theme: string;
}

export type TemplateSource = "curated" | "auto" | "default";

export type BookCollection = "modern" | "classics" | "sacred";

export type VisvarupaCorpus =
  "mbh" | "ram" | "veda" | "upan" | "gita" | "devi" | "trika" | "ashta" | "yoga";

export interface BookEvidenceRecord {
  id: string;
  paraphrase: string;
  section: string;
  page?: number;
  url?: string;
  limitNote?: string;
}

export interface BookReferenceLink {
  locus: string;
  label: string;
  url: string;
  excerpt?: string;
}

export interface BookClaim {
  id: string;
  statement: string;
  evidenceIds: string[];
  counterPrompt?: string;
}

export type PageKind = "front-matter" | "story" | "back-matter";

export interface PdfStructure {
  storyStartPage: number;
  storyEndPage: number;
  frontMatterPages: number[];
  backMatterPages: number[];
  confidence: "high" | "medium" | "low";
  reason: string;
  source: "heuristic" | "ai" | "user";
}

export interface ReadingProgress {
  bookId: string;
  currentPage: number;
  totalPages: number;
  completed: boolean;
  updatedAt: string;
}

export type BookEmotionMood =
  | "suspense"
  | "solemn"
  | "contemplative"
  | "warm"
  | "intimate"
  | "lively"
  | "scholarly"
  | "devotional";

export type AmbientBedId =
  | "none"
  | "library-warm"
  | "rain-monsoon"
  | "storm-wind"
  | "forest-breeze"
  | "ocean-waves"
  | "hearth-fire"
  | "tanpura-temple"
  | "spacecraft-hum";

export type SfxCueId =
  | "page-flip"
  | "thunder"
  | "rain-swell"
  | "door-creak"
  | "knock"
  | "footsteps"
  | "fire-crackle"
  | "wave-wash"
  | "temple-bell"
  | "conch-swell"
  | "war-drum"
  | "radio-ping"
  | "wind-gust"
  | "chime-complete"
  | "mic-start"
  | "mic-end";

export interface BookAudioProfile {
  speaker: string;
  proSpeaker?: string;
  narratorLabel?: string;
  pace: number;
  pitch: number;
  loudness: number;
  temperature: number;
  mood: BookEmotionMood;
  ambience: AmbientBedId;
  sfxPalette: SfxCueId[];
  regionalSpeakers?: Partial<Record<VoiceLanguageCode, string>>;
  emotionHint?: string;
}

export const RESEARCH_UPLOAD_SECTION = "Research papers";
export const UPLOAD_SECTION_NAME_LIMIT = 48;
export const RESPONSE_PROMPT_MAX_LENGTH = 400;

export interface Book {
  id: string;
  title: string;
  author: string;
  thesis: string;
  reference: string;
  genre: string;
  source: "sample" | "upload";
  documentKind?: "research-paper" | "novel" | "other";
  uploadSection?: string | null;
  collection?: BookCollection;
  mcpCorpus?: VisvarupaCorpus;
  coverIndex?: number;
  coverUrl?: string;
  pageCount?: number;
  createdAt?: string;
  connections?: BookConnection[];
  starterPrompts?: string[];
  templateSource?: TemplateSource;
  edition?: string;
  cardVersion?: string;
  keyterms?: string[];
  claims?: BookClaim[];
  evidence?: BookEvidenceRecord[];
  structure?: PdfStructure;
  hasPdfBinary?: boolean;
  audioProfile?: BookAudioProfile;
}

export interface SourcePassage {
  page: number;
  text: string;
}

export interface BookPagesResponse {
  bookId: string;
  pageCount: number;
  page: number;
  pages: SourcePassage[];
}

export interface SacredSyllabusEntry {
  id: string;
  group?: string;
  numberLabel: string;
  title: string;
  subtitle?: string;
  /** Default chapter/section path passed to /sacred/chapter (e.g. "2", "1.1", "isha", "ss.1") */
  chapterPath: string;
  /** Corpus prefix for verse loci in this section (e.g. "bg:", "mbh:", "up:") */
  locusPrefix: string;
  estimatedVerses?: number;
}

export interface SacredIntroduction {
  tradition: string;
  scopeNote: string;
  edition: string;
  verseCountLabel: string;
  thesis: string;
  keyConcepts: string[];
  claims: BookClaim[];
}

export interface FullSacredVerse {
  locus: string;
  verse: string;
  label: string;
  url: string;
  chapterName?: string;
  chapterTotalVerses?: number;
  speaker?: string;
  devanagari?: string;
  iast?: string;
  sanskritSource?: string;
  english: string;
  englishAttribution?: string;
  sectionAligned?: boolean;
  sectionTitle?: string;
  entities: Array<{ label: string; kind: string; url: string }>;
  parallels: Array<{ label: string; locus: string; url: string }>;
}

export interface SacredCanonHit {
  id: string;
  label: string;
  kind?: string;
  locus?: string;
  url: string;
  summary?: string;
}

export interface SacredOverviewResponse {
  bookId: string;
  corpus: VisvarupaCorpus;
  introduction: SacredIntroduction;
  syllabus: SacredSyllabusEntry[];
}

export interface SacredChapterResponse {
  bookId: string;
  corpus: VisvarupaCorpus;
  chapterPath: string;
  chapterName?: string;
  totalInChapter?: number;
  startVerse: number;
  limit: number;
  hasMore: boolean;
  verses: FullSacredVerse[];
  source: "visvarupa-live" | "offline-or-unavailable";
}

export interface SacredSearchResponse {
  bookId: string;
  corpus: VisvarupaCorpus;
  query: string;
  hits: SacredCanonHit[];
  source: "visvarupa-live" | "offline-or-unavailable";
}
