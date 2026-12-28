import type {
  Book,
  BookReferenceLink,
  FullSacredVerse,
  SacredCanonHit,
  SacredChapterResponse,
  SacredSearchResponse,
  VisvarupaCorpus,
} from "@book-tale/shared";
import { findSacredSection } from "./catalog/sacredSyllabus.js";

const MCP_ENDPOINT = "https://visvarupa.pages.dev/api/mcp";
const ALLOWED_ORIGIN = "https://visvarupa.pages.dev";
const DEFAULT_TIMEOUT_MS = 3_000;
const MAX_CACHE_ENTRIES = 200;
const CACHE_TTL_MS = 10 * 60_000;
const MAX_QUERY_TERMS = 3;
const MAX_VERSE_REFS = 2;
const MAX_EXCERPT_CHARS = 260;

const STOP_WORDS = new Set([
  "about",
  "above",
  "after",
  "again",
  "against",
  "always",
  "among",
  "another",
  "argue",
  "argues",
  "argument",
  "because",
  "before",
  "being",
  "between",
  "books",
  "cannot",
  "challenge",
  "claims",
  "could",
  "debate",
  "disagree",
  "does",
  "doesn",
  "doing",
  "during",
  "either",
  "every",
  "example",
  "first",
  "found",
  "from",
  "great",
  "have",
  "having",
  "holds",
  "ideas",
  "instead",
  "into",
  "itself",
  "justify",
  "large",
  "least",
  "make",
  "makes",
  "matter",
  "means",
  "might",
  "modern",
  "moral",
  "more",
  "never",
  "only",
  "other",
  "over",
  "people",
  "person",
  "point",
  "question",
  "rather",
  "really",
  "reason",
  "right",
  "same",
  "should",
  "since",
  "small",
  "society",
  "some",
  "someone",
  "still",
  "story",
  "strong",
  "strongest",
  "such",
  "than",
  "that",
  "their",
  "them",
  "then",
  "there",
  "these",
  "they",
  "thing",
  "think",
  "this",
  "those",
  "though",
  "through",
  "today",
  "under",
  "until",
  "using",
  "value",
  "values",
  "verse",
  "verses",
  "were",
  "what",
  "when",
  "where",
  "which",
  "while",
  "will",
  "with",
  "without",
  "would",
  "wrong",
  "your",
  "yours",
]);

interface CacheEntry {
  expiresAt: number;
  refs: BookReferenceLink[];
}

const verseCache = new Map<string, CacheEntry>();

function isAllowedVisvarupaUrl(rawUrl: string): boolean {
  try {
    const parsed = new URL(rawUrl);
    return parsed.origin === ALLOWED_ORIGIN && parsed.protocol === "https:";
  } catch {
    return false;
  }
}

function normalizeCacheKey(corpus: VisvarupaCorpus, query: string): string {
  return `${corpus}::${query.toLowerCase().replace(/\s+/g, " ").trim().slice(0, 160)}`;
}

function readCache(key: string): BookReferenceLink[] | null {
  const entry = verseCache.get(key);
  if (!entry) return null;
  if (Date.now() >= entry.expiresAt) {
    verseCache.delete(key);
    return null;
  }
  verseCache.delete(key);
  verseCache.set(key, entry);
  return entry.refs;
}

function writeCache(key: string, refs: BookReferenceLink[]): void {
  if (verseCache.has(key)) {
    verseCache.delete(key);
  } else if (verseCache.size >= MAX_CACHE_ENTRIES) {
    const oldest = verseCache.keys().next().value;
    if (oldest !== undefined) verseCache.delete(oldest);
  }
  verseCache.set(key, { expiresAt: Date.now() + CACHE_TTL_MS, refs });
}

const fullVerseCache = new Map<string, { expiresAt: number; verse: FullSacredVerse }>();

export function clearVisvarupaCache(): void {
  verseCache.clear();
  fullVerseCache.clear();
}

export function extractSearchTerms(query: string, bookKeyterms: string[] = []): string[] {
  const words = query
    .toLowerCase()
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9\s-]/g, " ")
    .split(/\s+/)
    .filter((word) => word.length >= 4 && !STOP_WORDS.has(word));

  const seen = new Set<string>();
  const terms: string[] = [];
  for (const word of words) {
    if (seen.has(word)) continue;
    seen.add(word);
    terms.push(word);
    if (terms.length >= MAX_QUERY_TERMS) break;
  }

  if (terms.length === 0) {
    for (const keyterm of bookKeyterms) {
      const token = keyterm
        .toLowerCase()
        .normalize("NFKD")
        .replace(/[\u0300-\u036f]/g, "")
        .replace(/[^a-z0-9\s]/g, " ")
        .trim()
        .split(/\s+/)
        .find((part) => part.length >= 4 && !STOP_WORDS.has(part));
      if (token && !seen.has(token)) {
        seen.add(token);
        terms.push(token);
        if (terms.length >= 2) break;
      }
    }
  }
  return terms;
}

export function parseSearchLoci(markdown: string): string[] {
  if (!markdown || /^No match for/im.test(markdown.trim())) return [];
  const loci: string[] = [];
  const seen = new Set<string>();
  const regex = /first cited\s+`([a-z]{2,4}:[a-z0-9.]+)`/gi;
  for (const match of markdown.matchAll(regex)) {
    const locus = match[1].trim();
    if (!seen.has(locus)) {
      seen.add(locus);
      loci.push(locus);
      if (loci.length >= MAX_VERSE_REFS + 2) break;
    }
  }
  return loci;
}

function capExcerpt(raw: string): string {
  const cleaned = raw
    .replace(/\[read the section\]\([^)]*\)/gi, "")
    .replace(/\s*…\s*$/, "")
    .replace(/\s+/g, " ")
    .trim();
  if (!cleaned) return "";
  if (cleaned.length <= MAX_EXCERPT_CHARS) return cleaned;
  return `${cleaned.slice(0, MAX_EXCERPT_CHARS - 1).trimEnd()}…`;
}

export function parseVerseMarkdown(
  markdown: string,
  fallbackLocus: string
): BookReferenceLink | null {
  if (!markdown) return null;
  const trimmed = markdown.trim();
  if (/does not exist|no chapter|not found|unknown verse/i.test(trimmed.slice(0, 160))) {
    return null;
  }

  // Match heading: ### Bhagavad Gītā 2.47 · [`bg:2.47`](https://visvarupa.pages.dev/...)
  const headingMatch = trimmed.match(
    /^###\s+([^\n·]+?)\s*·\s*\[`([^`]+)`\]\((https:\/\/[^)\s]+)\)/m
  );
  const readerMatch = trimmed.match(/\[Open in the Viśvarūpa reader\]\((https:\/\/[^)\s]+)\)/i);

  const label = headingMatch?.[1]?.trim() || fallbackLocus;
  const locus = headingMatch?.[2]?.trim() || fallbackLocus;
  const rawUrl = headingMatch?.[3]?.trim() || readerMatch?.[1]?.trim() || "";
  if (!rawUrl || !isAllowedVisvarupaUrl(rawUrl)) return null;

  // Prefer verse-aligned public-domain English translation when available.
  let excerpt = "";
  const verseAlignedMatch = trimmed.match(
    /^\*\*English\*\*\s*\((?:(?!aligned by section)[^)\n]|\([^)\n]*\))*\):\s*([^\n]+)/im
  );
  if (verseAlignedMatch?.[1]) {
    excerpt = capExcerpt(verseAlignedMatch[1]);
  } else {
    // For section-aligned public-domain English (e.g. Ganguli / Dutt), take a brief attributed excerpt.
    const sectionAlignedMatch = trimmed.match(
      /^\*\*English\*\*[^\n]*aligned by section[^\n]*\n\*[^*\n]+\*\s*—\s*([^\n]+)/im
    );
    if (sectionAlignedMatch?.[1]) {
      excerpt = capExcerpt(sectionAlignedMatch[1]);
    }
  }

  return {
    locus,
    label,
    url: rawUrl,
    ...(excerpt ? { excerpt } : {}),
  };
}

export interface DecodedMcpResult {
  text: string;
  structuredContent?: Record<string, unknown>;
}

function extractMcpPayload(parsed: {
  result?: {
    isError?: boolean;
    content?: { type?: string; text?: string }[];
    structuredContent?: Record<string, unknown>;
  };
}): DecodedMcpResult | null {
  if (!parsed.result || parsed.result.isError) return null;
  const text = parsed.result.content?.[0]?.text;
  if (typeof text !== "string") return null;
  return {
    text,
    structuredContent:
      parsed.result.structuredContent && typeof parsed.result.structuredContent === "object"
        ? parsed.result.structuredContent
        : undefined,
  };
}

function decodeMcpResponseDetailed(bodyText: string): DecodedMcpResult | null {
  const trimmed = bodyText.trim();
  if (!trimmed) return null;
  if (trimmed.startsWith("event:") || /\ndata:/.test(trimmed)) {
    const dataLines = trimmed
      .split(/\r?\n/)
      .filter((line) => line.startsWith("data:"))
      .map((line) => line.slice(5).trim())
      .filter(Boolean);
    if (dataLines.length === 0) return null;
    for (let i = dataLines.length - 1; i >= 0; i -= 1) {
      try {
        const candidate = JSON.parse(dataLines[i]) as Parameters<typeof extractMcpPayload>[0];
        if (candidate.result) return extractMcpPayload(candidate);
      } catch {
        // skip non-JSON heartbeat/partial lines
      }
    }
    return null;
  }
  const parsed = JSON.parse(trimmed) as Parameters<typeof extractMcpPayload>[0];
  return extractMcpPayload(parsed);
}

async function callVisvarupaToolDetailed(
  name: string,
  args: Record<string, unknown>,
  signal: AbortSignal,
  fetchImpl: typeof fetch
): Promise<DecodedMcpResult | null> {
  const response = await fetchImpl(MCP_ENDPOINT, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Accept: "application/json, text/event-stream",
    },
    signal,
    body: JSON.stringify({
      jsonrpc: "2.0",
      id: 1,
      method: "tools/call",
      params: { name, arguments: args },
    }),
  });
  if (!response.ok) return null;
  return decodeMcpResponseDetailed(await response.text());
}

async function callVisvarupaTool(
  name: string,
  args: Record<string, unknown>,
  signal: AbortSignal,
  fetchImpl: typeof fetch
): Promise<string | null> {
  const res = await callVisvarupaToolDetailed(name, args, signal, fetchImpl);
  return res?.text ?? null;
}

export interface FetchVisvarupaOptions {
  signal?: AbortSignal;
  timeoutMs?: number;
  fetchImpl?: typeof fetch;
  skipCache?: boolean;
}

export function selectAnchorLoci(book: Book, queryTerms: string[]): string[] {
  if (!book.evidence?.length || queryTerms.length === 0) return [];
  const scored: { locus: string; score: number }[] = [];
  for (const record of book.evidence) {
    const locusMatch = record.section.match(/\(([a-z]{2,4}:[a-z0-9.]+)\)/i);
    if (!locusMatch) continue;
    const haystack = `${record.paraphrase} ${record.section} ${record.limitNote ?? ""}`
      .toLowerCase()
      .normalize("NFKD")
      .replace(/[\u0300-\u036f]/g, "");
    let score = 0;
    for (const term of queryTerms) {
      const stem = term.length >= 6 ? term.slice(0, term.length - 2) : term;
      if (haystack.includes(term)) score += 2;
      else if (stem.length >= 4 && haystack.includes(stem)) score += 1;
    }
    if (score > 0) scored.push({ locus: locusMatch[1], score });
  }
  scored.sort((a, b) => b.score - a.score);
  return scored.slice(0, MAX_VERSE_REFS).map((item) => item.locus);
}

const CORPUS_LOCUS_PREFIXES: Record<VisvarupaCorpus, readonly string[]> = {
  mbh: ["mbh:"],
  ram: ["vr:"],
  veda: ["rv:", "av:", "yv:"],
  upan: ["up:"],
  gita: ["bg:"],
  devi: ["dm:"],
  trika: ["ks:"],
  ashta: ["ag:"],
  yoga: ["ys:"],
};

const SAFE_LOCUS_RE = /^[a-z]{2,4}:[a-z0-9.]+$/;

export function extractVisvarupaLocusFromUrl(rawUrl: string): string | null {
  if (!isAllowedVisvarupaUrl(rawUrl)) return null;
  try {
    const parsed = new URL(rawUrl);
    const locus = parsed.searchParams.get("v")?.trim().toLowerCase() ?? "";
    return SAFE_LOCUS_RE.test(locus) ? locus : null;
  } catch {
    return null;
  }
}

export async function fetchVisvarupaVerseByLocus(
  book: Book,
  rawLocus: string,
  options: FetchVisvarupaOptions = {}
): Promise<BookReferenceLink | null> {
  if (!book.mcpCorpus || options.signal?.aborted) return null;
  const locus = rawLocus.trim().toLowerCase();
  if (!SAFE_LOCUS_RE.test(locus)) return null;
  const allowedPrefixes = CORPUS_LOCUS_PREFIXES[book.mcpCorpus] ?? [];
  if (!allowedPrefixes.some((prefix) => locus.startsWith(prefix))) return null;

  const cacheKey = normalizeCacheKey(book.mcpCorpus, `locus:${locus}`);
  if (!options.skipCache && !options.fetchImpl) {
    const cached = readCache(cacheKey);
    if (cached) return cached[0] ?? null;
  }

  const fetchImpl = options.fetchImpl ?? fetch;
  const timeoutSignal = AbortSignal.timeout(options.timeoutMs ?? DEFAULT_TIMEOUT_MS);
  const requestSignal = options.signal
    ? AbortSignal.any([timeoutSignal, options.signal])
    : timeoutSignal;

  try {
    const md = await callVisvarupaTool("get_verse", { locus }, requestSignal, fetchImpl).catch(
      () => null
    );
    if (!md || requestSignal.aborted) return null;
    const parsed = parseVerseMarkdown(md, locus);
    if (!parsed) return null;
    if (!options.skipCache && !options.fetchImpl) {
      writeCache(cacheKey, [parsed]);
    }
    return parsed;
  } catch (err) {
    console.warn(`Visvarupa locus lookup skipped (${err instanceof Error ? err.name : "Error"}).`);
    return null;
  }
}

export async function fetchVisvarupaVerses(
  book: Book,
  query: string,
  options: FetchVisvarupaOptions = {}
): Promise<BookReferenceLink[]> {
  if (!book.mcpCorpus || options.signal?.aborted) return [];
  const terms = extractSearchTerms(query, book.keyterms);
  if (terms.length === 0) return [];

  const cacheKey = normalizeCacheKey(book.mcpCorpus, terms.join(" "));
  if (!options.skipCache && !options.fetchImpl) {
    const cached = readCache(cacheKey);
    if (cached) return cached;
  }

  const fetchImpl = options.fetchImpl ?? fetch;
  const timeoutSignal = AbortSignal.timeout(options.timeoutMs ?? DEFAULT_TIMEOUT_MS);
  const requestSignal = options.signal
    ? AbortSignal.any([timeoutSignal, options.signal])
    : timeoutSignal;

  try {
    const anchorLoci = selectAnchorLoci(book, terms);
    const searchResults =
      anchorLoci.length >= MAX_VERSE_REFS
        ? []
        : await Promise.all(
            terms.map((term) =>
              callVisvarupaTool(
                "search_canon",
                { query: term, text: book.mcpCorpus, limit: 4 },
                requestSignal,
                fetchImpl
              ).catch(() => null)
            )
          );
    if (requestSignal.aborted) return [];

    const candidateLoci: string[] = [];
    const seenLoci = new Set<string>();
    const addLocus = (locus: string) => {
      if (!seenLoci.has(locus) && candidateLoci.length < MAX_VERSE_REFS) {
        seenLoci.add(locus);
        candidateLoci.push(locus);
      }
    };

    for (const locus of anchorLoci) addLocus(locus);
    for (const markdown of searchResults) {
      if (!markdown) continue;
      for (const locus of parseSearchLoci(markdown)) addLocus(locus);
    }

    if (candidateLoci.length === 0) return [];

    const verseTexts = await Promise.all(
      candidateLoci.map((locus) =>
        callVisvarupaTool("get_verse", { locus }, requestSignal, fetchImpl).catch(() => null)
      )
    );
    if (requestSignal.aborted) return [];

    const refs: BookReferenceLink[] = [];
    for (let i = 0; i < candidateLoci.length; i += 1) {
      const md = verseTexts[i];
      if (!md) continue;
      const parsed = parseVerseMarkdown(md, candidateLoci[i]);
      if (parsed) refs.push(parsed);
    }

    if (!options.skipCache && !options.fetchImpl && refs.length > 0) {
      writeCache(cacheKey, refs);
    }
    return refs;
  } catch (err) {
    console.warn(`Visvarupa lookup skipped (${err instanceof Error ? err.name : "Error"}).`);
    return [];
  }
}

function readFullVerseCache(locus: string): FullSacredVerse | null {
  const entry = fullVerseCache.get(locus);
  if (!entry) return null;
  if (Date.now() >= entry.expiresAt) {
    fullVerseCache.delete(locus);
    return null;
  }
  fullVerseCache.delete(locus);
  fullVerseCache.set(locus, entry);
  return entry.verse;
}

function writeFullVerseCache(locus: string, verse: FullSacredVerse): void {
  if (fullVerseCache.has(locus)) {
    fullVerseCache.delete(locus);
  } else if (fullVerseCache.size >= 400) {
    const oldest = fullVerseCache.keys().next().value;
    if (oldest !== undefined) fullVerseCache.delete(oldest);
  }
  fullVerseCache.set(locus, { expiresAt: Date.now() + CACHE_TTL_MS, verse });
}

export function parseFullSacredVerse(
  result: DecodedMcpResult,
  fallbackLocus: string
): FullSacredVerse | null {
  const trimmed = result.text.trim();
  if (
    !trimmed ||
    /does not exist|no chapter|not found|unknown verse/i.test(trimmed.slice(0, 160))
  ) {
    return null;
  }

  const sc = result.structuredContent;
  if (sc) {
    const rawUrl = typeof sc.url === "string" ? sc.url : "";
    if (rawUrl && isAllowedVisvarupaUrl(rawUrl)) {
      const locus = typeof sc.locus === "string" ? sc.locus : fallbackLocus;
      const label = typeof sc.label === "string" ? sc.label : locus;
      const verse = typeof sc.verse === "string" ? sc.verse : (locus.split(".").pop() ?? "");
      const ch = sc.chapter as { name?: unknown; verses?: unknown } | undefined;
      const skt = sc.sanskrit as
        | { devanagari?: unknown; iast?: unknown; source?: unknown }
        | undefined;
      const spk = sc.speaker as { speaker?: unknown } | undefined;

      let english = "";
      let englishAttribution = "";
      let sectionAligned = false;
      let sectionTitle = "";
      const engObj = sc.english as
        | {
            verse_aligned?: { text?: unknown; translator?: unknown; source?: unknown }[];
            section_aligned?: { excerpt?: unknown; translator?: unknown; title?: unknown }[];
            text?: unknown;
            excerpt?: unknown;
            translator?: unknown;
            alignment?: unknown;
            section?: unknown;
          }
        | string
        | undefined;

      if (typeof engObj === "string") {
        english = engObj.trim();
      } else if (engObj && typeof engObj === "object") {
        if (Array.isArray(engObj.verse_aligned) && engObj.verse_aligned[0]?.text) {
          english = String(engObj.verse_aligned[0].text).trim();
          englishAttribution = String(
            engObj.verse_aligned[0].translator ?? engObj.verse_aligned[0].source ?? ""
          ).trim();
        } else if (typeof engObj.text === "string" && engObj.text.trim()) {
          english = engObj.text.trim();
          englishAttribution =
            typeof engObj.translator === "string" ? engObj.translator.trim() : "";
        } else if (typeof engObj.excerpt === "string" && engObj.excerpt.trim()) {
          english = engObj.excerpt.trim();
          englishAttribution =
            typeof engObj.translator === "string" ? engObj.translator.trim() : "";
          sectionAligned = engObj.alignment === "section";
          sectionTitle = typeof engObj.section === "string" ? engObj.section.trim() : "";
        } else if (Array.isArray(engObj.section_aligned) && engObj.section_aligned[0]?.excerpt) {
          english = String(engObj.section_aligned[0].excerpt).trim();
          englishAttribution = String(
            engObj.section_aligned[0].translator ?? engObj.section_aligned[0].title ?? ""
          ).trim();
          sectionAligned = true;
          sectionTitle =
            typeof engObj.section_aligned[0].title === "string"
              ? engObj.section_aligned[0].title.trim()
              : "";
        }
      }

      if (!english) {
        const engMatch = trimmed.match(/^\*\*English\*\*\s*\(([^)]+)\):\s*([^\n]+)/im);
        if (engMatch) {
          englishAttribution = engMatch[1].trim();
          english = engMatch[2].trim();
        } else {
          const fallbackRef = parseVerseMarkdown(trimmed, fallbackLocus);
          english = fallbackRef?.excerpt ?? "";
        }
      }

      const entities = Array.isArray(sc.linked_entities)
        ? sc.linked_entities
            .filter(
              (item): item is { label: string; kind?: string; url: string } =>
                Boolean(item) &&
                typeof (item as { label?: unknown }).label === "string" &&
                typeof (item as { url?: unknown }).url === "string" &&
                isAllowedVisvarupaUrl((item as { url: string }).url)
            )
            .slice(0, 6)
            .map((item) => ({
              label: item.label,
              kind: typeof item.kind === "string" ? item.kind : "entity",
              url: item.url,
            }))
        : [];

      const parallels = Array.isArray(sc.parallels)
        ? sc.parallels
            .filter(
              (item): item is { other: string; other_label?: string; url: string } =>
                Boolean(item) &&
                typeof (item as { other?: unknown }).other === "string" &&
                typeof (item as { url?: unknown }).url === "string" &&
                isAllowedVisvarupaUrl((item as { url: string }).url)
            )
            .slice(0, 4)
            .map((item) => ({
              label: typeof item.other_label === "string" ? item.other_label : item.other,
              locus: item.other,
              url: item.url,
            }))
        : [];

      return {
        locus,
        verse,
        label,
        url: rawUrl,
        chapterName: typeof ch?.name === "string" ? ch.name : undefined,
        chapterTotalVerses: typeof ch?.verses === "number" ? ch.verses : undefined,
        speaker: typeof spk?.speaker === "string" ? spk.speaker : undefined,
        devanagari: typeof skt?.devanagari === "string" ? skt.devanagari : undefined,
        iast: typeof skt?.iast === "string" ? skt.iast : undefined,
        sanskritSource: typeof skt?.source === "string" ? skt.source : undefined,
        english,
        englishAttribution: englishAttribution || undefined,
        sectionAligned: sectionAligned || undefined,
        sectionTitle: sectionTitle || undefined,
        entities,
        parallels,
      };
    }
  }

  // Fallback to markdown parsing when structuredContent is absent.
  const ref = parseVerseMarkdown(trimmed, fallbackLocus);
  if (!ref) return null;
  const quoteBlocks = [...trimmed.matchAll(/^>\s+([^\n]+)/gm)].map((m) => m[1].trim());
  const devanagari = quoteBlocks.find((line) => /[\u0900-\u097F]/.test(line));
  const iastLine = quoteBlocks.find((line) => line.startsWith("*") && line.endsWith("*"));
  const iast = iastLine ? iastLine.slice(1, -1).trim() : undefined;
  const speakerMatch = trimmed.match(/^\*\*Speaker:\*\*\s*([^\n]+)/m);
  const fullEngMatch = trimmed.match(/^\*\*English\*\*\s*\(([^)]+)\):\s*([^\n]+)/im);

  return {
    locus: ref.locus,
    verse: ref.locus.split(".").pop() ?? "",
    label: ref.label,
    url: ref.url,
    speaker: speakerMatch?.[1]?.trim(),
    devanagari,
    iast,
    english: fullEngMatch?.[2]?.trim() || ref.excerpt || "",
    englishAttribution: fullEngMatch?.[1]?.trim(),
    entities: [],
    parallels: [],
  };
}

export async function fetchFullSacredVerse(
  book: Book,
  rawLocus: string,
  options: FetchVisvarupaOptions = {}
): Promise<FullSacredVerse | null> {
  if (!book.mcpCorpus || options.signal?.aborted) return null;
  const locus = rawLocus.trim().toLowerCase();
  if (!SAFE_LOCUS_RE.test(locus)) return null;
  const allowedPrefixes = CORPUS_LOCUS_PREFIXES[book.mcpCorpus] ?? [];
  if (!allowedPrefixes.some((prefix) => locus.startsWith(prefix))) return null;

  if (!options.skipCache && !options.fetchImpl) {
    const cached = readFullVerseCache(locus);
    if (cached) return cached;
  }

  const fetchImpl = options.fetchImpl ?? fetch;
  const timeoutSignal = AbortSignal.timeout(options.timeoutMs ?? DEFAULT_TIMEOUT_MS);
  const requestSignal = options.signal
    ? AbortSignal.any([timeoutSignal, options.signal])
    : timeoutSignal;

  try {
    const res = await callVisvarupaToolDetailed("get_verse", { locus }, requestSignal, fetchImpl);
    if (!res || requestSignal.aborted) return null;
    const parsed = parseFullSacredVerse(res, locus);
    if (parsed && !options.skipCache && !options.fetchImpl) {
      writeFullVerseCache(locus, parsed);
    }
    return parsed;
  } catch {
    return null;
  }
}

const SAFE_CHAPTER_PATH_RE = /^[a-z0-9.]+$/;

export async function fetchVisvarupaChapter(
  book: Book,
  rawChapterPath: string,
  options: FetchVisvarupaOptions & {
    locusPrefix?: string;
    startVerse?: number;
    limit?: number;
  } = {}
): Promise<SacredChapterResponse> {
  const corpus = book.mcpCorpus;
  const startVerse = Math.max(1, Math.trunc(options.startVerse ?? 1));
  const limit = Math.min(40, Math.max(1, Math.trunc(options.limit ?? 25)));
  const chapterPath = rawChapterPath.trim().toLowerCase();

  const unavailable = (): SacredChapterResponse => ({
    bookId: book.id,
    corpus: corpus ?? "gita",
    chapterPath,
    startVerse,
    limit,
    hasMore: false,
    verses: [],
    source: "offline-or-unavailable",
  });

  if (!corpus || !SAFE_CHAPTER_PATH_RE.test(chapterPath)) return unavailable();

  const allowedPrefixes = CORPUS_LOCUS_PREFIXES[corpus];
  const prefix =
    options.locusPrefix && allowedPrefixes.includes(options.locusPrefix)
      ? options.locusPrefix
      : allowedPrefixes[0];
  const verseOptions = { ...options, timeoutMs: options.timeoutMs ?? 6_000 };
  const first = await fetchFullSacredVerse(
    book,
    `${prefix}${chapterPath}.${startVerse}`,
    verseOptions
  );
  if (!first) return unavailable();

  const totalInChapter =
    first.chapterTotalVerses ?? findSacredSection(corpus, chapterPath, prefix)?.estimatedVerses;
  if (totalInChapter !== undefined && startVerse > totalInChapter) return unavailable();
  const endVerse = totalInChapter
    ? Math.min(totalInChapter, startVerse + limit - 1)
    : startVerse + limit - 1;

  // Section-aligned corpora (e.g. Mahābhārata / Rāmāyaṇa) return the same section-opening English
  // for every verse in a section when Sanskrit is non-redistributable. Collapse duplicates cleanly.
  if (first.sectionAligned && !first.devanagari && endVerse > startVerse) {
    const second = await fetchFullSacredVerse(book, `${prefix}${chapterPath}.${startVerse + 1}`, {
      ...options,
      timeoutMs: options.timeoutMs ?? 6_000,
    });
    if (!second) return unavailable();
    if (
      second.sectionAligned &&
      !second.devanagari &&
      second.sectionTitle === first.sectionTitle &&
      second.english === first.english
    ) {
      return {
        bookId: book.id,
        corpus,
        chapterPath,
        chapterName: first.sectionTitle || first.chapterName,
        totalInChapter,
        startVerse,
        limit,
        hasMore: false,
        verses: [first],
        source: "visvarupa-live",
      };
    }
  }

  const verses: FullSacredVerse[] = [first];
  const remainingNums: number[] = [];
  for (let v = startVerse + 1; v <= endVerse; v += 1) {
    remainingNums.push(v);
  }

  const BATCH_SIZE = 6;
  for (let i = 0; i < remainingNums.length; i += BATCH_SIZE) {
    if (options.signal?.aborted) return unavailable();
    const batch = remainingNums.slice(i, i + BATCH_SIZE);
    const batchResults = await Promise.all(
      batch.map((v) =>
        fetchFullSacredVerse(book, `${prefix}${chapterPath}.${v}`, {
          ...options,
          timeoutMs: options.timeoutMs ?? 6_000,
        })
      )
    );
    for (const item of batchResults) {
      if (!item) return unavailable();
      verses.push(item);
    }
  }
  if (options.signal?.aborted) return unavailable();

  const hasMore = totalInChapter ? endVerse < totalInChapter : verses.length === limit;

  return {
    bookId: book.id,
    corpus,
    chapterPath,
    chapterName: first.chapterName,
    totalInChapter,
    startVerse,
    limit,
    hasMore,
    verses,
    source: "visvarupa-live",
  };
}

export async function searchVisvarupaCanon(
  book: Book,
  rawQuery: string,
  options: FetchVisvarupaOptions = {}
): Promise<SacredSearchResponse> {
  const corpus = book.mcpCorpus;
  const query = rawQuery.trim().slice(0, 160);
  if (!corpus || !query || options.signal?.aborted) {
    return {
      bookId: book.id,
      corpus: corpus ?? "gita",
      query,
      hits: [],
      source: "offline-or-unavailable",
    };
  }

  const fetchImpl = options.fetchImpl ?? fetch;
  const timeoutSignal = AbortSignal.timeout(options.timeoutMs ?? 5_000);
  const requestSignal = options.signal
    ? AbortSignal.any([timeoutSignal, options.signal])
    : timeoutSignal;

  try {
    const res = await callVisvarupaToolDetailed(
      "search_canon",
      { query, text: corpus, limit: 15 },
      requestSignal,
      fetchImpl
    );
    if (!res || requestSignal.aborted) {
      return {
        bookId: book.id,
        corpus,
        query,
        hits: [],
        source: "offline-or-unavailable",
      };
    }

    const hits: SacredCanonHit[] = [];
    const seen = new Set<string>();
    const sc = res.structuredContent as
      | {
          results?: Array<{
            id?: unknown;
            label?: unknown;
            kind?: unknown;
            first_cited?: unknown;
            url?: unknown;
            summary?: unknown;
          }>;
        }
      | undefined;

    if (sc && Array.isArray(sc.results)) {
      for (const item of sc.results) {
        const url = typeof item.url === "string" ? item.url : "";
        const label = typeof item.label === "string" ? item.label : "";
        const id = typeof item.id === "string" ? item.id : label;
        const locus = typeof item.first_cited === "string" ? item.first_cited : undefined;
        if (!label || !url || !isAllowedVisvarupaUrl(url) || seen.has(id)) continue;
        seen.add(id);
        hits.push({
          id,
          label,
          kind: typeof item.kind === "string" ? item.kind : undefined,
          locus,
          url,
          summary: typeof item.summary === "string" ? item.summary : undefined,
        });
      }
    }

    if (hits.length === 0) {
      const lineRe =
        /\[\*\*([^\]]+)\*\*\]\((https:\/\/[^)\s]+)\)(?:[^`\n]*`([a-z]{2,4}:[a-z0-9.]+)`)?/gi;
      for (const match of res.text.matchAll(lineRe)) {
        const label = match[1].trim();
        const url = match[2].trim();
        const locus = match[3]?.trim();
        if (!isAllowedVisvarupaUrl(url) || seen.has(url)) continue;
        seen.add(url);
        hits.push({ id: locus ?? url, label, locus, url });
        if (hits.length >= 15) break;
      }
    }

    return {
      bookId: book.id,
      corpus,
      query,
      hits,
      source: "visvarupa-live",
    };
  } catch {
    return {
      bookId: book.id,
      corpus,
      query,
      hits: [],
      source: "offline-or-unavailable",
    };
  }
}
