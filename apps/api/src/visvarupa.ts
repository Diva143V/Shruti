import type { Book, BookReferenceLink, VisvarupaCorpus } from "@book-tale/shared";

const MCP_ENDPOINT = "https://visvarupa.pages.dev/api/mcp";
const ALLOWED_ORIGIN = "https://visvarupa.pages.dev";
const DEFAULT_TIMEOUT_MS = 3_000;
const MAX_CACHE_ENTRIES = 200;
const CACHE_TTL_MS = 10 * 60_000;
const MAX_QUERY_TERMS = 3;
const MAX_VERSE_REFS = 2;
const MAX_EXCERPT_CHARS = 260;

const STOP_WORDS = new Set([
  "about", "above", "after", "again", "against", "always", "among", "another",
  "argue", "argues", "argument", "because", "before", "being", "between", "books",
  "cannot", "challenge", "claims", "could", "debate", "disagree", "does", "doesn",
  "doing", "during", "either", "every", "example", "first", "found", "from",
  "great", "have", "having", "holds", "ideas", "instead", "into", "itself",
  "justify", "large", "least", "make", "makes", "matter", "means", "might",
  "modern", "moral", "more", "never", "only", "other", "over", "people",
  "person", "point", "question", "rather", "really", "reason", "right", "same",
  "should", "since", "small", "society", "some", "someone", "still", "story",
  "strong", "strongest", "such", "than", "that", "their", "them", "then",
  "there", "these", "they", "thing", "think", "this", "those", "though",
  "through", "today", "under", "until", "using", "value", "values", "verse",
  "verses", "were", "what", "when", "where", "which", "while", "will",
  "with", "without", "would", "wrong", "your", "yours",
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

export function clearVisvarupaCache(): void {
  verseCache.clear();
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
  let match: RegExpExecArray | null;
  while ((match = regex.exec(markdown)) !== null) {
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

export function parseVerseMarkdown(markdown: string, fallbackLocus: string): BookReferenceLink | null {
  if (!markdown) return null;
  const trimmed = markdown.trim();
  if (/does not exist|no chapter|not found|unknown verse/i.test(trimmed.slice(0, 160))) {
    return null;
  }

  // Match heading: ### Bhagavad Gītā 2.47 · [`bg:2.47`](https://visvarupa.pages.dev/...)
  const headingMatch = trimmed.match(
    /^###\s+([^\n·]+?)\s*·\s*\[`([^`]+)`\]\((https:\/\/[^)\s]+)\)/m
  );
  const readerMatch = trimmed.match(
    /\[Open in the Viśvarūpa reader\]\((https:\/\/[^)\s]+)\)/i
  );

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

function decodeMcpResponse(bodyText: string): string | null {
  const trimmed = bodyText.trim();
  if (!trimmed) return null;
  let jsonPayload = trimmed;
  if (trimmed.startsWith("event:") || /\ndata:/.test(trimmed)) {
    const dataLines = trimmed
      .split(/\r?\n/)
      .filter((line) => line.startsWith("data:"))
      .map((line) => line.slice(5).trim())
      .filter(Boolean);
    if (dataLines.length === 0) return null;
    // Prefer the last JSON event carrying a result payload (skip heartbeats).
    for (let i = dataLines.length - 1; i >= 0; i -= 1) {
      try {
        const candidate = JSON.parse(dataLines[i]) as {
          result?: { isError?: boolean; content?: { type?: string; text?: string }[] };
        };
        if (candidate.result) {
          if (candidate.result.isError) return null;
          const text = candidate.result.content?.[0]?.text;
          return typeof text === "string" ? text : null;
        }
      } catch {
        // skip non-JSON heartbeat/partial lines
      }
    }
    return null;
  }
  const parsed = JSON.parse(jsonPayload) as {
    result?: { isError?: boolean; content?: { type?: string; text?: string }[] };
  };
  if (parsed.result?.isError) return null;
  const text = parsed.result?.content?.[0]?.text;
  return typeof text === "string" ? text : null;
}

async function callVisvarupaTool(
  name: string,
  args: Record<string, unknown>,
  signal: AbortSignal,
  fetchImpl: typeof fetch
): Promise<string | null> {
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
  return decodeMcpResponse(await response.text());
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
