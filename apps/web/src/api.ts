import type {
  AuthSessionResponse,
  AuthUser,
  BookPagesResponse,
  BookReferenceLink,
  CustomGlossaryEntry,
  DebatePassageSeed,
  DigestRequest,
  DigestResponse,
  FullSacredVerse,
  GroupMemoryItem,
  GroupMemoryNominateRequest,
  GroupMemoryReviewRequest,
  JournalEntry,
  MemoryReflectionResponse,
  MemoryRetainRequest,
  ProfileStatsResponse,
  ReadingProgress,
  RecapRequest,
  RecapResponse,
  SacredChapterResponse,
  SacredOverviewResponse,
  SacredSearchResponse,
  SarvamKeyStatus,
  TranslateRequest,
  TranslateResponse,
  VoiceOptionsResponse,
  VoiceSettings,
} from "@book-tale/shared";
import { toWireGlossary, useVoiceSettingsStore } from "./stores/useVoiceSettingsStore";

export class ApiError extends Error {
  constructor(
    message: string,
    public readonly status: number
  ) {
    super(message);
    this.name = "ApiError";
  }
}

export async function request<T>(path: string, init?: RequestInit): Promise<T> {
  const response = await fetch(path, init);
  let data: Record<string, unknown> = {};
  try {
    data = (await response.json()) as Record<string, unknown>;
  } catch {
    // Non-JSON error body
  }
  if (!response.ok) {
    const msg =
      typeof data.error === "string" && data.error
        ? data.error
        : "Something went wrong. Please try again.";
    throw new ApiError(msg, response.status);
  }
  return data as T;
}

const GROUP_CODE_KEY = "book-tale.group-code.v1";
const USE_MEMORY_KEY = "book-tale.use-memory.v1";
const VOICE_SETTINGS_KEY = "book-tale.voice-settings.v1";
const DEBATE_PASSAGE_SEED_KEY = "book-tale.debate-passage-seed.v1";

export function writeDebatePassageSeed(seed: DebatePassageSeed): void {
  try {
    const cleanText = seed.text.trim().slice(0, 2000);
    if (!cleanText) return;
    window.sessionStorage.setItem(
      DEBATE_PASSAGE_SEED_KEY,
      JSON.stringify({
        bookId: seed.bookId,
        label: seed.label.slice(0, 120),
        text: cleanText,
        source: seed.source,
      })
    );
  } catch {
    // ignore storage errors
  }
}

export function consumeDebatePassageSeed(bookId: string): DebatePassageSeed | null {
  try {
    const raw = window.sessionStorage.getItem(DEBATE_PASSAGE_SEED_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<DebatePassageSeed>;
    if (parsed.bookId !== bookId) return null;
    window.sessionStorage.removeItem(DEBATE_PASSAGE_SEED_KEY);
    if (
      typeof parsed.text !== "string" ||
      !parsed.text.trim() ||
      typeof parsed.label !== "string" ||
      (parsed.source !== "original" && parsed.source !== "translated")
    ) {
      return null;
    }
    return {
      bookId,
      label: parsed.label.slice(0, 120),
      text: parsed.text.trim().slice(0, 2000),
      source: parsed.source,
    };
  } catch {
    return null;
  }
}

export const FALLBACK_VOICE_SETTINGS: VoiceSettings = {
  ttsModel: "bulbul:v4-flash",
  speaker: "sanchita_en_companion",
  languageCode: "en-IN",
  pace: 1.0,
  pitch: 0.0,
  loudness: 1.0,
  temperature: 0.6,
};

const VALID_TTS_MODELS = new Set(["bulbul:v4-flash", "bulbul:v4-pro", "bulbul:v3"]);
const VALID_LANG_CODES = new Set([
  "en-IN",
  "hi-IN",
  "bn-IN",
  "gu-IN",
  "kn-IN",
  "ml-IN",
  "mr-IN",
  "od-IN",
  "pa-IN",
  "ta-IN",
  "te-IN",
]);
const SAFE_SPEAKER_RE = /^[a-z0-9_]{2,64}$/;

function clampFinite(value: unknown, fallback: number, min: number, max: number): number {
  if (typeof value !== "number" || !Number.isFinite(value)) return fallback;
  return Math.min(max, Math.max(min, value));
}

function scopedKey(base: string): string {
  return activeStorageUserId ? `${base}.u.${activeStorageUserId}` : base;
}

export function readStoredVoiceSettings(
  bookId?: string,
  defaults = FALLBACK_VOICE_SETTINGS
): VoiceSettings {
  try {
    const base = bookId ? `${VOICE_SETTINGS_KEY}.book.${bookId}` : VOICE_SETTINGS_KEY;
    const raw = window.localStorage.getItem(scopedKey(base));
    if (!raw) return { ...defaults };
    const parsed = JSON.parse(raw) as Partial<VoiceSettings>;
    const ttsModel =
      typeof parsed.ttsModel === "string" && VALID_TTS_MODELS.has(parsed.ttsModel)
        ? (parsed.ttsModel as VoiceSettings["ttsModel"])
        : defaults.ttsModel;
    const defaultSpeaker =
      ttsModel === defaults.ttsModel
        ? defaults.speaker
        : ttsModel === "bulbul:v4-pro"
          ? "aparna_en_companion"
          : ttsModel === "bulbul:v3"
            ? "shubh"
            : FALLBACK_VOICE_SETTINGS.speaker;
    const speaker =
      typeof parsed.speaker === "string" && SAFE_SPEAKER_RE.test(parsed.speaker.trim())
        ? parsed.speaker.trim()
        : defaultSpeaker;
    const languageCode =
      typeof parsed.languageCode === "string" && VALID_LANG_CODES.has(parsed.languageCode)
        ? (parsed.languageCode as VoiceSettings["languageCode"])
        : defaults.languageCode;
    return {
      ttsModel,
      speaker,
      languageCode,
      pace: clampFinite(parsed.pace, defaults.pace, 0.5, 2.0),
      pitch: clampFinite(parsed.pitch, defaults.pitch, -0.5, 0.5),
      loudness: clampFinite(parsed.loudness, defaults.loudness, 0.1, 2.5),
      temperature: clampFinite(parsed.temperature, defaults.temperature, 0.01, 1.0),
    };
  } catch {
    return { ...defaults };
  }
}

export function writeStoredVoiceSettings(settings: VoiceSettings, bookId?: string): void {
  try {
    const base = bookId ? `${VOICE_SETTINGS_KEY}.book.${bookId}` : VOICE_SETTINGS_KEY;
    window.localStorage.setItem(scopedKey(base), JSON.stringify(settings));
  } catch {
    // ignore quota errors
  }
}

export function clearStoredBookVoiceSettings(bookId: string): void {
  try {
    window.localStorage.removeItem(scopedKey(`${VOICE_SETTINGS_KEY}.book.${bookId}`));
  } catch {
    // ignore restricted storage
  }
}

const RESPONSE_PROMPT_KEY = "book-tale.response-prompt.v1";

export function readStoredResponsePrompt(): string {
  try {
    const raw = window.localStorage.getItem(scopedKey(RESPONSE_PROMPT_KEY));
    return typeof raw === "string" ? raw.slice(0, 400) : "";
  } catch {
    return "";
  }
}

export function writeStoredResponsePrompt(value: string): void {
  try {
    const trimmed = value.slice(0, 400);
    const key = scopedKey(RESPONSE_PROMPT_KEY);
    if (trimmed.trim()) {
      window.localStorage.setItem(key, trimmed);
    } else {
      window.localStorage.removeItem(key);
    }
  } catch {
    // ignore quota errors
  }
}

export function getVoiceOptions(signal?: AbortSignal) {
  return request<VoiceOptionsResponse>("/api/voice/options", { signal });
}

export function getSarvamKeyStatus(signal?: AbortSignal) {
  return request<SarvamKeyStatus>("/api/settings/sarvam-key", { signal });
}

export function saveSarvamKey(apiKey: string) {
  return request<SarvamKeyStatus>("/api/settings/sarvam-key", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ apiKey }),
  });
}

export function clearSarvamKey() {
  return request<SarvamKeyStatus>("/api/settings/sarvam-key", { method: "DELETE" });
}

export async function previewVoice(voice: VoiceSettings, signal?: AbortSignal): Promise<Blob> {
  const response = await fetch("/api/voice/preview", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ voice }),
    signal,
  });
  if (!response.ok) {
    let message = "Unable to preview voice right now.";
    try {
      const data = (await response.json()) as { error?: string };
      if (typeof data.error === "string" && data.error) message = data.error;
    } catch {
      // ignore non-JSON body
    }
    throw new ApiError(message, response.status);
  }
  return response.blob();
}

export function speakMessage(
  text: string,
  voice: VoiceSettings,
  signal?: AbortSignal,
  mood?: import("@book-tale/shared").BookEmotionMood,
  glossary?: CustomGlossaryEntry[]
) {
  const effectiveGlossary = glossary ?? toWireGlossary(useVoiceSettingsStore.getState().glossary);
  return request<{ format: string; chunks: string[] }>("/api/voice/speak", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      text,
      voice,
      ...(mood ? { mood } : {}),
      ...(effectiveGlossary.length > 0 ? { glossary: effectiveGlossary } : {}),
    }),
    signal,
  });
}

export function getBookPages(
  bookId: string,
  page = 1,
  limit = 1,
  signal?: AbortSignal,
  options?: { byPdfPage?: boolean }
) {
  const qs = options?.byPdfPage
    ? new URLSearchParams({ pdfPage: String(page) })
    : new URLSearchParams({
        page: String(page),
        limit: String(limit),
      });
  return request<BookPagesResponse>(
    `/api/books/${encodeURIComponent(bookId)}/pages?${qs.toString()}`,
    { signal }
  );
}

const PROGRESS_KEY_PREFIX = "book-tale.reading-progress.v2.";
const LEGACY_PROGRESS_KEY_PREFIX = "book-tale.reading-progress.v1.";

let activeStorageUserId: string | null = null;

export function setActiveStorageUser(userId: string | null): void {
  activeStorageUserId = userId;
}

export function getActiveStorageUser(): string | null {
  return activeStorageUserId;
}

function progressStorageKey(bookId: string): string {
  return activeStorageUserId
    ? `${PROGRESS_KEY_PREFIX}${activeStorageUserId}.${bookId}`
    : `${LEGACY_PROGRESS_KEY_PREFIX}${bookId}`;
}

export function clearDebatePassageSeed(): void {
  try {
    window.sessionStorage.removeItem(DEBATE_PASSAGE_SEED_KEY);
  } catch {
    // ignore storage errors
  }
}

export function clearUserSessionPrefs(): void {
  try {
    const keysToRemove: string[] = [];
    for (let i = 0; i < window.localStorage.length; i += 1) {
      const key = window.localStorage.key(i);
      if (!key) continue;
      if (
        key === GROUP_CODE_KEY ||
        key.startsWith(`${GROUP_CODE_KEY}.u.`) ||
        key === USE_MEMORY_KEY ||
        key.startsWith(`${USE_MEMORY_KEY}.u.`) ||
        key === VOICE_SETTINGS_KEY ||
        key.startsWith(`${VOICE_SETTINGS_KEY}.`) ||
        key === RESPONSE_PROMPT_KEY ||
        key.startsWith(`${RESPONSE_PROMPT_KEY}.u.`) ||
        key === "book-tale.sound-prefs.v2" ||
        key.startsWith("book-tale.sound-prefs.v2.u.")
      ) {
        keysToRemove.push(key);
      }
    }
    for (const key of keysToRemove) {
      window.localStorage.removeItem(key);
    }
  } catch {
    // ignore storage errors
  }
}

export function getAuthMe(signal?: AbortSignal) {
  return request<AuthSessionResponse>("/api/auth/me", { signal });
}

export function registerUser(username: string, password: string, claimExistingData = false) {
  return request<{
    user: AuthUser;
    claimed?: { uploadsMoved: number; journalMoved: number; progressMoved: number };
  }>("/api/auth/register", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ username, password, claimExistingData }),
  });
}

export function loginUser(username: string, password: string) {
  return request<{ user: AuthUser }>("/api/auth/login", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ username, password }),
  });
}

export function logoutUser() {
  return request<{ ok: true }>("/api/auth/logout", { method: "POST" });
}

export function getProfileStats(signal?: AbortSignal) {
  return request<ProfileStatsResponse>("/api/profile", { signal });
}

export function updateProfileUsername(username: string) {
  return request<{ user: AuthUser }>("/api/profile/username", {
    method: "PATCH",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ username }),
  });
}

export function updateProfilePassword(currentPassword: string, newPassword: string) {
  return request<{ ok: true }>("/api/profile/password", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ currentPassword, newPassword }),
  });
}

export function readLocalProgress(bookId: string): ReadingProgress | null {
  try {
    const raw = window.localStorage.getItem(progressStorageKey(bookId));
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<ReadingProgress>;
    if (
      typeof parsed.currentPage !== "number" ||
      typeof parsed.totalPages !== "number" ||
      !Number.isFinite(parsed.currentPage) ||
      !Number.isFinite(parsed.totalPages)
    ) {
      return null;
    }
    return {
      bookId,
      currentPage: Math.max(1, Math.floor(parsed.currentPage)),
      totalPages: Math.max(1, Math.floor(parsed.totalPages)),
      completed: Boolean(parsed.completed),
      updatedAt: typeof parsed.updatedAt === "string" ? parsed.updatedAt : new Date().toISOString(),
    };
  } catch {
    return null;
  }
}

export function writeLocalProgress(progress: ReadingProgress): void {
  try {
    window.localStorage.setItem(progressStorageKey(progress.bookId), JSON.stringify(progress));
  } catch {
    // ignore quota errors
  }
}

export function getReadingProgress(bookId: string, signal?: AbortSignal) {
  return request<{ progress: ReadingProgress | null; persistent: boolean }>(
    `/api/books/${encodeURIComponent(bookId)}/progress`,
    { signal }
  );
}

export function saveReadingProgress(
  bookId: string,
  payload: { currentPage: number; totalPages: number; completed: boolean },
  signal?: AbortSignal
) {
  return request<{ progress: ReadingProgress; persistent: boolean }>(
    `/api/books/${encodeURIComponent(bookId)}/progress`,
    {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
      signal,
    }
  );
}

export function updateBookStructure(
  bookId: string,
  payload: { storyStartPage: number; storyEndPage?: number }
) {
  return request<import("@book-tale/shared").Book>(
    `/api/books/${encodeURIComponent(bookId)}/structure`,
    {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    }
  );
}

export function postTranslate(payload: TranslateRequest, signal?: AbortSignal) {
  return request<TranslateResponse>("/api/translate", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload),
    signal,
  });
}

export function readStoredGroupCode(): string {
  try {
    return window.localStorage.getItem(scopedKey(GROUP_CODE_KEY)) ?? "";
  } catch {
    return "";
  }
}

export function writeStoredGroupCode(code: string): void {
  try {
    const trimmed = code.trim();
    const key = scopedKey(GROUP_CODE_KEY);
    if (trimmed) window.localStorage.setItem(key, trimmed);
    else window.localStorage.removeItem(key);
  } catch {
    // ignore quota errors
  }
}

export function readStoredUseMemory(): boolean {
  try {
    const raw = window.localStorage.getItem(scopedKey(USE_MEMORY_KEY));
    return raw === null ? true : raw === "1";
  } catch {
    return true;
  }
}

export function writeStoredUseMemory(enabled: boolean): void {
  try {
    window.localStorage.setItem(scopedKey(USE_MEMORY_KEY), enabled ? "1" : "0");
  } catch {
    // ignore
  }
}

export function postDigest(payload: DigestRequest, signal?: AbortSignal) {
  return request<DigestResponse>("/api/digest", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload),
    signal,
  });
}

export function postRecap(payload: RecapRequest, signal?: AbortSignal) {
  return request<RecapResponse>("/api/recap", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload),
    signal,
  });
}

export function retainMemory(payload: MemoryRetainRequest, idempotencyKey: string) {
  return request<{ accepted?: boolean; saved: boolean; queued?: boolean; reason?: string }>(
    "/api/memory/retain",
    {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "Idempotency-Key": idempotencyKey,
      },
      body: JSON.stringify(payload),
    }
  );
}

export function reflectMemory(signal?: AbortSignal) {
  return request<MemoryReflectionResponse>("/api/memory/reflect", { signal });
}

export function clearMemory() {
  return request<{ cleared: boolean }>("/api/memory", { method: "DELETE" });
}

export function nominateGroupMemory(payload: GroupMemoryNominateRequest) {
  return request<GroupMemoryItem>("/api/groups/nominate", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload),
  });
}

export function getGroupQueue(bookId: string, groupCode: string, signal?: AbortSignal) {
  return request<{ items: GroupMemoryItem[] }>(`/api/groups/${encodeURIComponent(bookId)}/queue`, {
    headers: { "X-Group-Code": groupCode },
    signal,
  });
}

export function reviewGroupMemory(bookId: string, payload: GroupMemoryReviewRequest) {
  return request<GroupMemoryItem>(`/api/groups/${encodeURIComponent(bookId)}/review`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload),
  });
}

export function getJournalRemote() {
  return request<{ entries: JournalEntry[]; persistent: boolean }>("/api/journal");
}

export function saveJournalRemote(entry: JournalEntry) {
  return request<JournalEntry>("/api/journal", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(entry),
  });
}

export function updateJournalNoteRemote(id: string, recapNote: string) {
  return request<JournalEntry>(`/api/journal/${encodeURIComponent(id)}`, {
    method: "PATCH",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ recapNote: recapNote.trim() || undefined }),
  });
}

export function deleteJournalRemote(id: string) {
  return request<{ deleted: true; id: string }>(`/api/journal/${encodeURIComponent(id)}`, {
    method: "DELETE",
  });
}

export interface ApiFlashcardRecord {
  id: string;
  bookId: string;
  front: string;
  back: string;
  sourcePage?: number;
  dueAt: string;
  stability: number;
  difficulty: number;
  scheduledDays: number;
  learningSteps: number;
  reps: number;
  lapses: number;
  state: number;
  lastReviewedAt?: string;
  createdAt: string;
}

export function listFlashcards(options?: { bookId?: string; dueOnly?: boolean }) {
  const params = new URLSearchParams();
  if (options?.bookId) params.set("bookId", options.bookId);
  if (options?.dueOnly) params.set("dueOnly", "1");
  const qs = params.toString();
  return request<{ flashcards: ApiFlashcardRecord[]; persistent: boolean }>(
    `/api/flashcards${qs ? `?${qs}` : ""}`
  );
}

export function createFlashcard(input: {
  bookId: string;
  front: string;
  back: string;
  sourcePage?: number;
}) {
  return request<{ flashcard: ApiFlashcardRecord }>("/api/flashcards", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(input),
  });
}

export function reviewFlashcard(id: string, rating: 1 | 2 | 3 | 4) {
  return request<{ flashcard: ApiFlashcardRecord }>(
    `/api/flashcards/${encodeURIComponent(id)}/review`,
    {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ rating }),
    }
  );
}

export function deleteFlashcard(id: string) {
  return request<{ deleted: boolean; id: string }>(`/api/flashcards/${encodeURIComponent(id)}`, {
    method: "DELETE",
  });
}

export function getVisvarupaContext(
  bookId: string,
  params: { locus?: string; q?: string },
  signal?: AbortSignal
) {
  const qs = new URLSearchParams();
  if (params.locus) qs.set("locus", params.locus);
  else if (params.q) qs.set("q", params.q);
  return request<{
    refs: BookReferenceLink[];
    source: "visvarupa-live" | "fallback" | "local-only";
  }>(`/api/books/${encodeURIComponent(bookId)}/visvarupa?${qs.toString()}`, { signal });
}

export function getSacredOverview(bookId: string, signal?: AbortSignal) {
  return request<SacredOverviewResponse>(
    `/api/books/${encodeURIComponent(bookId)}/sacred/overview`,
    { signal }
  );
}

export function getSacredChapter(
  bookId: string,
  params: { path: string; prefix?: string; start?: number; limit?: number },
  signal?: AbortSignal
) {
  const qs = new URLSearchParams();
  qs.set("path", params.path);
  if (params.prefix) qs.set("prefix", params.prefix);
  if (params.start) qs.set("start", String(params.start));
  if (params.limit) qs.set("limit", String(params.limit));
  return request<SacredChapterResponse>(
    `/api/books/${encodeURIComponent(bookId)}/sacred/chapter?${qs.toString()}`,
    { signal }
  );
}

export function getSacredVerse(bookId: string, locus: string, signal?: AbortSignal) {
  const qs = new URLSearchParams({ locus });
  return request<{ verse: FullSacredVerse }>(
    `/api/books/${encodeURIComponent(bookId)}/sacred/verse?${qs.toString()}`,
    { signal }
  );
}

export function searchSacredCanon(bookId: string, query: string, signal?: AbortSignal) {
  const qs = new URLSearchParams({ q: query });
  return request<SacredSearchResponse>(
    `/api/books/${encodeURIComponent(bookId)}/sacred/search?${qs.toString()}`,
    { signal }
  );
}
