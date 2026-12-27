import { z } from "zod";
import type {
  Book,
  BookReferenceLink,
  DebateRequest,
  DebateResponse,
  DigestResponse,
  GroupMemoryItem,
  Message,
  ReaderMemory,
  RecapResponse,
  SocraticPersonaId,
  SourcePassage,
  SpokenSegment,
} from "@book-tale/shared";
import { verifyReply } from "../grounding.js";
import { sanitizeUntrustedText, wrapSanitizedJsonBlock } from "../security/promptGuard.js";
import { epochKeyFor, getCachedDigest, getDigestEpoch, setCachedDigest } from "./digestCache.js";
import {
  assembleSystemPrompt,
  buildDigestPrompt,
  buildRecapPrompt,
  capMemoryText,
  normalizeCustomPrompt,
  normalizeGroupMemories,
  normalizeGroupTensions,
  normalizeReaderMemories,
} from "./prompts.js";
import { callChatModel } from "./sarvamChat.js";
import { splitSpokenSegments } from "./segments.js";

export const mode = process.env.SARVAM_MODE === "live" ? "live" : "demo";

export interface DebateOptions {
  mode?: "demo" | "live";
  callModel?: (systemPrompt: string, messages: Message[]) => Promise<string>;
  interruptedSegment?: SpokenSegment;
  readerMemories?: ReaderMemory[];
  groupMemories?: GroupMemoryItem[];
  verseRefs?: BookReferenceLink[];
  customPrompt?: string;
  persona?: SocraticPersonaId;
  signal?: AbortSignal;
  apiKey?: string;
}

export interface DigestOptions {
  mode?: "demo" | "live";
  callModel?: (systemPrompt: string, messages: Message[]) => Promise<string>;
  skipCache?: boolean;
  groupKey?: string;
  groupRevision?: string;
  groupTensions?: string[];
  customPrompt?: string;
  /** Called only on a cache miss so reflection never runs on hits. Return null on transient failure to skip caching. */
  resolveGroupTensions?: () => Promise<string[] | null>;
  signal?: AbortSignal;
  apiKey?: string;
}

export interface RecapOptions {
  mode?: "demo" | "live";
  callModel?: (systemPrompt: string, messages: Message[]) => Promise<string>;
  signal?: AbortSignal;
  apiKey?: string;
}

export async function debate(
  book: Book,
  messages: DebateRequest["messages"],
  sources: SourcePassage[] = [],
  options: DebateOptions = {}
): Promise<DebateResponse> {
  const activeMode = options.mode ?? mode;
  const invokeModel =
    options.callModel ??
    ((systemPrompt: string, nextMessages: Message[]) =>
      callChatModel(systemPrompt, nextMessages, { signal: options.signal, apiKey: options.apiKey }));
  const isUploadedPdf = book.source === "upload";
  const readerMemories = normalizeReaderMemories(options.readerMemories);
  const groupMemories = normalizeGroupMemories(options.groupMemories);
  const verseRefs = options.verseRefs?.filter((ref) => ref.locus && ref.url) ?? [];
  let content: string;

  const customPrompt = normalizeCustomPrompt(options.customPrompt);

  if (activeMode === "demo") {
    if (isUploadedPdf) {
      const importedDocument = book.hasPdfBinary === false;
      const locus = importedDocument ? `section ${sources[0]?.page}` : `PDF page ${sources[0]?.page}`;
      content =
        sources.length > 0
          ? `This is a scripted demo response citing ${locus}. Which claim in the retrieved passages below do you disagree with, and what evidence would challenge it?`
          : importedDocument
            ? `This is a scripted demo response. I don't have enough evidence in the supplied document passages to address that claim. Which term or section from your document would you like to examine?`
            : `This is a scripted demo response. I don't have enough evidence in the supplied PDF passages to address that claim. Which term or section from your PDF would you like to examine?`;
    } else if (verseRefs.length > 0) {
      content = `This is a scripted demo response anchored to ${verseRefs[0].locus}. Consider this interpretation: ${book.thesis} What concrete example would make you question that argument?`;
    } else {
      content = `This is a scripted demo response. Consider this interpretation: ${book.thesis} What concrete example would make you question that argument?`;
    }
  } else {
    content = await invokeModel(
      assembleSystemPrompt(
        book,
        sources,
        {
          interruptedSegment: options.interruptedSegment,
          isFirstTurn: messages.length === 1,
          verseRefs,
          customPrompt,
          persona: options.persona,
        },
        readerMemories,
        groupMemories
      ),
      messages
    );
  }

  const grounding = verifyReply(content, sources, isUploadedPdf);
  return {
    mode: activeMode,
    sources,
    grounding,
    message: { role: "assistant", content },
    ...(readerMemories.length > 0 ? { recalledMemories: readerMemories } : {}),
    ...(groupMemories.length > 0 ? { groupMemories } : {}),
    ...(verseRefs.length > 0 ? { verseRefs } : {}),
  };
}

function defaultEvidenceIds(book: Book, sources: SourcePassage[]): string[] | undefined {
  if (book.source === "sample" && book.evidence?.length) {
    return book.evidence.map((record) => record.id);
  }
  if (book.source === "upload" && sources.length > 0) {
    return [...new Set(sources.map((source) => `pdf-p${source.page}`))];
  }
  return undefined;
}

function buildDemoDigestScript(book: Book, sources: SourcePassage[]): string {
  if (book.source === "upload") {
    if (sources.length > 0) {
      return (
        `This is a scripted demo digest drawn from your uploaded excerpt. ` +
        `The material centers on this idea: ${book.thesis} ` +
        `It invites readers to test what evidence actually supports the claim rather than accepting it passively. ` +
        `Which claim from that retrieved excerpt would you pause and challenge first?`
      );
    }
    return (
      `This is a scripted demo digest. ` +
      `I don't have enough evidence in the supplied PDF passages to narrate a grounded summary of ${book.title}. ` +
      `Which chapter, section, or term from your PDF would you like me to examine next?`
    );
  }

  const firstEvidence = book.evidence?.[0];
  if (firstEvidence) {
    const limitSentence = firstEvidence.limitNote
      ? `At the same time, the book qualifies that position: ${firstEvidence.limitNote} `
      : "";
    return (
      `This is a scripted demo digest for ${book.title} by ${book.author}. ` +
      `${book.thesis} ${firstEvidence.paraphrase} ${limitSentence}` +
      `Where does that principle break down in modern life?`
    );
  }

  return (
    `This is a scripted demo digest for ${book.title} by ${book.author}. ` +
    `${book.thesis} Even an enduring classic leaves real tradeoffs unresolved when tested against everyday constraints. ` +
    `What concrete example from your own experience would push back on this idea?`
  );
}

export async function generateDigest(
  book: Book,
  sources: SourcePassage[] = [],
  options: DigestOptions = {}
): Promise<DigestResponse> {
  const activeMode = options.mode ?? mode;
  const isUploadedPdf = book.source === "upload";
  const groupSuffix = options.groupKey?.trim() || "solo";
  const revision = options.groupRevision?.trim() || "0";
  const epochKey = epochKeyFor(book.id, groupSuffix);
  const customPrompt = normalizeCustomPrompt(options.customPrompt);
  const useCache =
    !isUploadedPdf &&
    activeMode === "live" &&
    !options.skipCache &&
    !options.callModel &&
    !customPrompt;
  const sourcesKey = sources.map((s) => s.page).join(",");
  const cacheKey = JSON.stringify([
    book.id,
    book.cardVersion ?? "default",
    sourcesKey,
    groupSuffix,
    revision,
  ]);

  if (useCache) {
    const cached = getCachedDigest(cacheKey);
    if (cached) {
      return { ...cached, cached: true };
    }
  }

  // Capture epoch BEFORE async tension reflection so an approval committing during
  // reflection prevents the stale snapshot from populating the cache afterward.
  const startEpoch = getDigestEpoch(epochKey);
  let cacheable = useCache;
  let resolvedTensions = options.groupTensions;
  if (activeMode === "live" && options.resolveGroupTensions) {
    const loaded = await options.resolveGroupTensions();
    options.signal?.throwIfAborted();
    if (loaded === null) {
      resolvedTensions = [];
      cacheable = false;
    } else {
      resolvedTensions = loaded;
    }
  }
  const groupTensions = normalizeGroupTensions(resolvedTensions);

  let script: string;
  if (activeMode === "demo") {
    script = buildDemoDigestScript(book, sources);
  } else {
    options.signal?.throwIfAborted();
    const invokeModel =
      options.callModel ??
      ((prompt, messages) =>
        callChatModel(prompt, messages, {
          maxTokens: 500,
          temperature: 0.5,
          signal: options.signal,
          apiKey: options.apiKey,
        }));
    script = await invokeModel(buildDigestPrompt(book, sources, groupTensions, customPrompt), [
      { role: "user", content: "Deliver the spoken audio digest now." },
    ]);
  }

  const grounding = verifyReply(script, sources, isUploadedPdf);
  const response: DigestResponse = {
    bookId: book.id,
    mode: activeMode,
    script,
    segments: splitSpokenSegments(script, defaultEvidenceIds(book, sources)),
    sources,
    grounding,
    cached: false,
  };

  if (cacheable && !options.signal?.aborted && getDigestEpoch(epochKey) === startEpoch) {
    setCachedDigest(cacheKey, book.id, groupSuffix, response);
  }

  return response;
}

const recapSchema = z.object({
  readerPosition: z.string().trim().min(5).max(400),
  strongestCounterargument: z.string().trim().min(5).max(400),
  openQuestion: z.string().trim().min(5).max(300),
});

function buildFallbackRecap(
  book: Book,
  messages: Message[],
  activeMode: "demo" | "live"
): RecapResponse {
  const lastUser = [...messages].reverse().find((m) => m.role === "user" && m.content.trim());
  const readerPosition = lastUser
    ? `You argued: ${capMemoryText(lastUser.content, 240)}`
    : `You opened a discussion on ${book.title} without recording a final position.`;
  return {
    readerPosition,
    strongestCounterargument: capMemoryText(book.thesis, 240),
    openQuestion: `What concrete evidence would make you revise your stance on ${book.title}?`,
    mode: activeMode,
  };
}

function parseRecapJson(raw: string): Omit<RecapResponse, "mode"> | null {
  const stripped = raw
    .trim()
    .replace(/^```(?:json)?\s*/i, "")
    .replace(/\s*```$/i, "")
    .trim();
  let parsedJson: unknown;
  try {
    parsedJson = JSON.parse(stripped);
  } catch {
    return null;
  }
  const validated = recapSchema.safeParse(parsedJson);
  if (!validated.success) return null;
  const baseQuestion = validated.data.openQuestion.replace(/[.!]+$/, "").trim();
  if (baseQuestion.replace(/\?+$/, "").trim().length < 5) return null;
  const openQuestion = baseQuestion.endsWith("?")
    ? baseQuestion
    : `${baseQuestion.slice(0, 299).trimEnd()}?`;
  return { ...validated.data, openQuestion };
}

export async function recap(
  book: Book,
  messages: Message[],
  options: RecapOptions = {}
): Promise<RecapResponse> {
  const activeMode = options.mode ?? mode;
  if (activeMode === "demo" || messages.length === 0) {
    return buildFallbackRecap(book, messages, activeMode);
  }
  const invokeModel =
    options.callModel ??
    ((prompt, nextMessages) =>
      callChatModel(prompt, nextMessages, {
        maxTokens: 300,
        temperature: 0.3,
        signal: options.signal,
        apiKey: options.apiKey,
      }));

  const transcript = wrapSanitizedJsonBlock(
    "debate_transcript",
    JSON.stringify(
      messages.map((message) => ({
        role: message.role,
        content: sanitizeUntrustedText(message.content, 4000),
      }))
    )
  );
  const raw = await invokeModel(buildRecapPrompt(book), [
    {
      role: "user",
      content: `Produce the JSON recap now from this untrusted debate transcript: ${transcript}`,
    },
  ]);
  const parsed = parseRecapJson(raw);
  if (!parsed) {
    return buildFallbackRecap(book, messages, activeMode);
  }
  return { ...parsed, mode: activeMode };
}
