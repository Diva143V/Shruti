import { createHash, randomUUID } from "node:crypto";
import type { Message } from "@book-tale/shared";
import { books } from "./books.js";
import type { AppConfig, MemoryMode } from "./config.js";

/**
 * Local structural copies matching docs/diva_phase2_plan.md verbatim so Phase 3
 * stays conflict-free until Diva's Phase 2 PR lands in packages/shared/src/index.ts.
 */
export interface ReaderMemory {
  id?: string;
  bookId?: string;
  bookTitle?: string;
  text: string;
}

export interface MemoryReflectionResponse {
  mode: MemoryMode;
  text: string;
  memoryCount: number;
  generatedAt: string;
}

export interface MemoryRetainRequest {
  bookId: string;
  bookTitle: string;
  thesis: string;
  messages: Message[];
  recapNote?: string;
}

export interface GroupMemoryItem {
  id: string;
  bookId: string;
  distilledArgument: string;
  claimId?: string;
  counterQuestion?: string;
  status: "pending" | "approved" | "rejected";
  createdAt: string;
}

export interface GroupMemoryNominateRequest {
  inviteCode: string;
  bookId: string;
  distilledArgument: string;
  claimId?: string;
  counterQuestion?: string;
}

export interface GroupMemoryReviewRequest {
  inviteCode: string;
  itemId: string;
  decision: "approved" | "rejected";
}

export class GroupMemoryError extends Error {
  constructor(
    message: string,
    public readonly status: 400 | 404 | 409 = 400
  ) {
    super(message);
    this.name = "GroupMemoryError";
  }
}

export interface MemoryAdapter {
  readonly mode: MemoryMode;
  retain(bankId: string, content: string, metadata?: Record<string, string>): Promise<void>;
  recall(bankId: string, query: string, limit: number, signal?: AbortSignal): Promise<string[]>;
  reflect(bankId: string, query: string, signal?: AbortSignal): Promise<string>;
  clear(bankId: string): Promise<void>;
  count?(bankId: string): Promise<number>;
}

const MAX_RECALLED = 3;
const MAX_MEMORY_CHARS = 280;
const MAX_TENSION_ITEMS = 2;
const MAX_TENSION_CHARS = 220;
const RECALL_TIMEOUT_MS = 2_500;
const REFLECT_TIMEOUT_MS = 8_000;

const STOPWORDS = new Set([
  "the", "and", "for", "that", "this", "with", "from", "are", "was", "were",
  "have", "has", "had", "not", "but", "what", "which", "who", "when", "where",
  "why", "how", "about", "into", "their", "there", "they", "them", "these",
  "those", "your", "you", "our", "should", "would", "could", "does", "did",
  "can", "will", "just", "more", "some", "any", "than", "then", "also", "been",
  "book", "author", "page", "pdf", "think", "really", "make", "mean", "says",
  "agree", "disagree", "only", "very", "like", "here", "over", "most", "even",
]);

function sha256Hex(value: string): string {
  return createHash("sha256").update(value).digest("hex");
}

function truncateText(text: string, max = MAX_MEMORY_CHARS): string {
  const cleaned = text.replace(/\s+/g, " ").trim();
  if (cleaned.length <= max) return cleaned;
  return `${cleaned.slice(0, max - 1).trimEnd()}…`;
}

function tokenize(text: string): string[] {
  const matches = text.toLowerCase().match(/[\p{L}\p{N}]{3,}/gu) ?? [];
  return [...new Set(matches.filter((token) => !STOPWORDS.has(token)))];
}

function countTermHits(text: string, terms: string[]): number {
  if (terms.length === 0) return 0;
  let score = 0;
  const lower = text.toLowerCase();
  for (const term of terms) {
    const escaped = term.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    const re = new RegExp(`(?<![\\p{L}\\p{N}])${escaped}(?![\\p{L}\\p{N}])`, "gu");
    const matches = lower.match(re);
    if (matches) score += matches.length;
  }
  return score;
}

function combineSignals(timeoutMs: number, external?: AbortSignal): AbortSignal {
  const timeout = AbortSignal.timeout(timeoutMs);
  if (!external) return timeout;
  return AbortSignal.any([timeout, external]);
}

async function withTimeout<T>(
  promise: Promise<T>,
  timeoutMs: number,
  fallback: T
): Promise<T> {
  let timer: NodeJS.Timeout | undefined;
  try {
    return await Promise.race([
      promise,
      new Promise<T>((resolve) => {
        timer = setTimeout(() => resolve(fallback), timeoutMs);
        timer.unref?.();
      }),
    ]);
  } finally {
    if (timer) clearTimeout(timer);
  }
}

export function isCuratedBookId(bookId: string): boolean {
  return books.some((book) => book.id === bookId);
}

export function deriveBankId(owner: string): string {
  const normalized = owner.trim();
  if (!normalized) {
    throw new Error("Owner identifier is required to derive a memory bank ID.");
  }
  return `book-tale-${sha256Hex(normalized).slice(0, 24)}`;
}

export function deriveGroupHash(inviteCode: string): string {
  const normalized = inviteCode.trim().toLowerCase();
  if (!normalized) {
    throw new GroupMemoryError("A group invite code is required.", 400);
  }
  if (normalized.length > 128) {
    throw new GroupMemoryError("Group invite code is too long.", 400);
  }
  return sha256Hex(normalized).slice(0, 16);
}

export function deriveGroupBankId(inviteCode: string, bookId: string): string {
  if (!isCuratedBookId(bookId)) {
    throw new GroupMemoryError(
      "Group memory is available only for curated library books, not uploaded PDFs.",
      400
    );
  }
  return `book-tale-grp-${deriveGroupHash(inviteCode)}-${bookId}`;
}

export function createNoopAdapter(): MemoryAdapter {
  return {
    mode: "off",
    async retain() {},
    async recall() {
      return [];
    },
    async reflect() {
      return "";
    },
    async clear() {},
    async count() {
      return 0;
    },
  };
}

interface StoredMemoryRecord {
  id: string;
  content: string;
  metadata?: Record<string, string>;
  createdAt: number;
}

export function createInMemoryAdapter(): MemoryAdapter {
  const banks = new Map<string, StoredMemoryRecord[]>();

  return {
    mode: "demo",
    async retain(bankId, content, metadata) {
      const cleaned = content.replace(/\s+/g, " ").trim();
      if (!cleaned) return;
      const list = banks.get(bankId) ?? [];
      list.push({
        id: randomUUID(),
        content: cleaned,
        metadata,
        createdAt: Date.now(),
      });
      // Keep bounded in-memory history per bank
      if (list.length > 100) {
        list.splice(0, list.length - 100);
      }
      banks.set(bankId, list);
    },
    async recall(bankId, query, limit) {
      const list = banks.get(bankId);
      if (!list || list.length === 0 || limit <= 0) return [];
      const terms = tokenize(query);
      const ranked = list
        .map((record, index) => ({
          record,
          index,
          score: countTermHits(record.content, terms),
        }))
        .sort((a, b) => b.score - a.score || b.index - a.index);
      return ranked.slice(0, limit).map((item) => item.record.content);
    },
    async reflect(bankId) {
      const list = banks.get(bankId);
      if (!list || list.length === 0) return "";

      const termCounts = new Map<string, number>();
      const bookTitles = new Set<string>();
      for (const record of list) {
        const title = record.metadata?.bookTitle;
        if (title) bookTitles.add(title);
        for (const term of tokenize(record.content)) {
          termCounts.set(term, (termCounts.get(term) ?? 0) + 1);
        }
      }
      const topThemes = [...termCounts.entries()]
        .filter(([, count]) => count >= 2)
        .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
        .slice(0, 4)
        .map(([term]) => term);

      const latest = truncateText(list[list.length - 1].content, 160);
      const scope =
        bookTitles.size > 0
          ? `across ${[...bookTitles].slice(0, 4).join(", ")}`
          : `across ${list.length} saved ${list.length === 1 ? "note" : "notes"}`;
      const themeNote =
        topThemes.length > 0
          ? `Recurring themes include ${topThemes.join(", ")}.`
          : "Add more saved debates to reveal stronger cross-book patterns.";
      return `In demo memory ${scope}. ${themeNote} Latest stance: "${latest}"`;
    },
    async clear(bankId) {
      banks.delete(bankId);
    },
    async count(bankId) {
      return banks.get(bankId)?.length ?? 0;
    },
  };
}

function extractRecallTexts(payload: unknown): string[] {
  if (!payload || typeof payload !== "object") return [];
  const obj = payload as Record<string, unknown>;
  const candidates = Array.isArray(obj.results)
    ? obj.results
    : Array.isArray(obj.memories)
      ? obj.memories
      : Array.isArray(obj.items)
        ? obj.items
        : [];
  const texts: string[] = [];
  for (const item of candidates) {
    if (typeof item === "string" && item.trim()) {
      texts.push(item.trim());
    } else if (item && typeof item === "object") {
      const rec = item as Record<string, unknown>;
      const value = rec.text ?? rec.content ?? rec.memory;
      if (typeof value === "string" && value.trim()) {
        texts.push(value.trim());
      }
    }
  }
  return texts;
}

export interface HindsightAdapterOptions {
  baseUrl: string;
  apiKey?: string;
  fetchImpl?: typeof fetch;
}

export function createHindsightAdapter(options: HindsightAdapterOptions): MemoryAdapter {
  const baseUrl = options.baseUrl.replace(/\/+$/, "");
  const apiKey = options.apiKey?.trim() || "";
  const fetchImpl = options.fetchImpl ?? fetch;

  const headers = (): Record<string, string> => {
    const out: Record<string, string> = { "Content-Type": "application/json" };
    if (apiKey) out.Authorization = `Bearer ${apiKey}`;
    return out;
  };

  return {
    mode: "live",
    async retain(bankId, content, metadata) {
      const response = await fetchImpl(
        `${baseUrl}/v1/default/banks/${encodeURIComponent(bankId)}/memories`,
        {
          method: "POST",
          headers: headers(),
          signal: AbortSignal.timeout(REFLECT_TIMEOUT_MS),
          body: JSON.stringify({
            items: [{ content, metadata }],
          }),
        }
      );
      if (!response.ok) {
        throw new Error(`Hindsight retain failed (${response.status})`);
      }
    },
    async recall(bankId, query, limit, signal) {
      const response = await fetchImpl(
        `${baseUrl}/v1/default/banks/${encodeURIComponent(bankId)}/memories/recall`,
        {
          method: "POST",
          headers: headers(),
          signal: combineSignals(RECALL_TIMEOUT_MS, signal),
          body: JSON.stringify({ query, limit }),
        }
      );
      if (!response.ok) {
        throw new Error(`Hindsight recall failed (${response.status})`);
      }
      const data = await response.json();
      return extractRecallTexts(data).slice(0, limit);
    },
    async reflect(bankId, query, signal) {
      const response = await fetchImpl(
        `${baseUrl}/v1/default/banks/${encodeURIComponent(bankId)}/reflect`,
        {
          method: "POST",
          headers: headers(),
          signal: combineSignals(REFLECT_TIMEOUT_MS, signal),
          body: JSON.stringify({ query }),
        }
      );
      if (!response.ok) {
        throw new Error(`Hindsight reflect failed (${response.status})`);
      }
      const data = (await response.json()) as Record<string, unknown>;
      const text = data.text ?? data.reflection ?? data.answer;
      return typeof text === "string" ? text.trim() : "";
    },
    async clear(bankId) {
      const response = await fetchImpl(
        `${baseUrl}/v1/default/banks/${encodeURIComponent(bankId)}/memories`,
        {
          method: "DELETE",
          headers: headers(),
          signal: AbortSignal.timeout(REFLECT_TIMEOUT_MS),
        }
      );
      if (!response.ok) {
        throw new Error(`Hindsight clear failed (${response.status})`);
      }
    },
  };
}

let cachedAdapter: { key: string; adapter: MemoryAdapter } | undefined;

export function getMemoryAdapter(config: Pick<AppConfig, "hindsightMode" | "hindsightApiUrl" | "hindsightApiKey">): MemoryAdapter {
  const key = `${config.hindsightMode}:${config.hindsightApiUrl}:${config.hindsightApiKey ? "auth" : "noauth"}`;
  if (cachedAdapter?.key === key) {
    return cachedAdapter.adapter;
  }
  const adapter =
    config.hindsightMode === "live"
      ? createHindsightAdapter({
          baseUrl: config.hindsightApiUrl,
          apiKey: config.hindsightApiKey,
        })
      : config.hindsightMode === "demo"
        ? createInMemoryAdapter()
        : createNoopAdapter();
  cachedAdapter = { key, adapter };
  return adapter;
}

function logMemoryError(operation: string, error: unknown): void {
  const label = error instanceof Error ? error.name : "UnknownError";
  console.warn(`Memory ${operation} skipped (${label}).`);
}

function formatRetainedStance(input: MemoryRetainRequest): string {
  const userTurns = input.messages
    .filter((message) => message.role === "user")
    .map((message) => message.content.replace(/\s+/g, " ").trim())
    .filter(Boolean);
  const parts: string[] = [`Book: ${input.bookTitle}.`];
  if (userTurns.length > 0) {
    parts.push(`Reader argued: ${userTurns.slice(-3).join(" | ")}`);
  }
  const note = input.recapNote?.replace(/\s+/g, " ").trim();
  if (note) {
    parts.push(`Note: ${note}`);
  }
  return truncateText(parts.join(" "), 500);
}

export async function recallReaderMemory(
  owner: string,
  bookId: string,
  query: string,
  adapter: MemoryAdapter = createNoopAdapter(),
  signal?: AbortSignal
): Promise<ReaderMemory[]> {
  if (adapter.mode === "off") return [];
  const cleanQuery = query.trim();
  if (!cleanQuery) return [];
  try {
    const bankId = deriveBankId(owner);
    const items = await withTimeout(
      adapter.recall(bankId, cleanQuery, MAX_RECALLED, signal),
      RECALL_TIMEOUT_MS,
      []
    );
    return items
      .map((text) => truncateText(text, MAX_MEMORY_CHARS))
      .filter(Boolean)
      .slice(0, MAX_RECALLED)
      .map((text) => ({ bookId, text }));
  } catch (error) {
    logMemoryError("recall", error);
    return [];
  }
}

export async function retainDebateMemory(
  owner: string,
  input: MemoryRetainRequest,
  adapter: MemoryAdapter = createNoopAdapter()
): Promise<void> {
  if (adapter.mode === "off") return;
  const userCount = input.messages.filter((m) => m.role === "user" && m.content.trim()).length;
  if (userCount === 0 && !input.recapNote?.trim()) return;

  const bankId = deriveBankId(owner);
  const content = formatRetainedStance(input);
  try {
    await adapter.retain(bankId, content, {
      bookId: input.bookId,
      bookTitle: input.bookTitle,
      source: "reader-debate",
    });
  } catch (error) {
    logMemoryError("retain", error);
  }
}

export async function reflectReaderJourney(
  owner: string,
  adapter: MemoryAdapter = createNoopAdapter(),
  signal?: AbortSignal
): Promise<MemoryReflectionResponse> {
  const generatedAt = new Date().toISOString();
  if (adapter.mode === "off") {
    return {
      mode: "off",
      text: "Cross-book memory is turned off on this server.",
      memoryCount: 0,
      generatedAt,
    };
  }
  const bankId = deriveBankId(owner);
  let memoryCount = 0;
  try {
    if (adapter.count) {
      memoryCount = await adapter.count(bankId);
      if (memoryCount === 0) {
        return {
          mode: adapter.mode,
          text: "No saved debate stances yet. Save a debate to start building your cross-book reflection.",
          memoryCount: 0,
          generatedAt,
        };
      }
    }
    const text = await withTimeout(
      adapter.reflect(
        bankId,
        "Summarize how this reader's arguments, recurring tensions, and stances have evolved across books in 2 to 4 concise sentences.",
        signal
      ),
      REFLECT_TIMEOUT_MS,
      ""
    );
    if (!text.trim()) {
      return {
        mode: adapter.mode,
        text: "No saved debate stances yet. Save a debate to start building your cross-book reflection.",
        memoryCount,
        generatedAt,
      };
    }
    return {
      mode: adapter.mode,
      text: truncateText(text, 700),
      memoryCount,
      generatedAt,
    };
  } catch (error) {
    logMemoryError("reflect", error);
    return {
      mode: adapter.mode,
      text: "Unable to synthesize cross-book memory right now. Your saved debates are still available below.",
      memoryCount,
      generatedAt,
    };
  }
}

export async function clearReaderMemory(
  owner: string,
  adapter: MemoryAdapter = createNoopAdapter()
): Promise<void> {
  if (adapter.mode === "off") return;
  const bankId = deriveBankId(owner);
  await adapter.clear(bankId);
}

/**
 * In-memory staging queue for opt-in, distilled group objections.
 * Items stay strictly hidden from group recall until explicitly approved.
 */
export type GroupQueueStore = Map<string, GroupMemoryItem[]>;

const defaultGroupQueue: GroupQueueStore = new Map();

export function createGroupQueueStore(): GroupQueueStore {
  return new Map();
}

function queueKey(inviteCode: string, bookId: string): { groupHash: string; key: string } {
  if (!isCuratedBookId(bookId)) {
    throw new GroupMemoryError(
      "Group memory is available only for curated library books, not uploaded PDFs.",
      400
    );
  }
  const groupHash = deriveGroupHash(inviteCode);
  return { groupHash, key: `${groupHash}:${bookId}` };
}

export function nominateGroupMemory(
  input: GroupMemoryNominateRequest,
  queue: GroupQueueStore = defaultGroupQueue
): GroupMemoryItem {
  const { key } = queueKey(input.inviteCode, input.bookId);
  const distilled = truncateText(input.distilledArgument, MAX_MEMORY_CHARS);
  if (!distilled) {
    throw new GroupMemoryError("Provide a short distilled argument to share.", 400);
  }
  const counterQuestion = input.counterQuestion?.trim()
    ? truncateText(input.counterQuestion, 200)
    : undefined;
  const item: GroupMemoryItem = {
    id: randomUUID(),
    bookId: input.bookId,
    distilledArgument: distilled,
    ...(input.claimId?.trim() ? { claimId: input.claimId.trim().slice(0, 64) } : {}),
    ...(counterQuestion ? { counterQuestion } : {}),
    status: "pending",
    createdAt: new Date().toISOString(),
  };
  const items = queue.get(key) ?? [];
  items.push(item);
  queue.set(key, items);
  return item;
}

export function listGroupMemoryQueue(
  inviteCode: string,
  bookId: string,
  queue: GroupQueueStore = defaultGroupQueue
): GroupMemoryItem[] {
  const { key } = queueKey(inviteCode, bookId);
  return [...(queue.get(key) ?? [])].sort((a, b) => b.createdAt.localeCompare(a.createdAt));
}

export async function reviewGroupMemory(
  inviteCode: string,
  bookId: string,
  itemId: string,
  decision: "approved" | "rejected",
  adapter: MemoryAdapter = createNoopAdapter(),
  queue: GroupQueueStore = defaultGroupQueue,
  onApproved?: (groupHash: string, approvedBookId: string) => void
): Promise<GroupMemoryItem> {
  const { groupHash, key } = queueKey(inviteCode, bookId);
  const items = queue.get(key) ?? [];
  const item = items.find((entry) => entry.id === itemId);
  if (!item) {
    throw new GroupMemoryError("Group nomination not found.", 404);
  }
  if (item.status !== "pending") {
    throw new GroupMemoryError(`This nomination was already ${item.status}.`, 409);
  }
  item.status = decision;

  if (decision === "approved") {
    const bankId = deriveGroupBankId(inviteCode, bookId);
    const content = item.counterQuestion
      ? `${item.distilledArgument} Open question: ${item.counterQuestion}`
      : item.distilledArgument;
    if (adapter.mode !== "off") {
      try {
        await adapter.retain(bankId, truncateText(content, 500), {
          bookId,
          source: "group-approved",
        });
      } catch (error) {
        logMemoryError("group-retain", error);
      }
    }
    onApproved?.(groupHash, bookId);
  }

  return item;
}

export async function recallGroupMemory(
  inviteCode: string,
  bookId: string,
  query: string,
  adapter: MemoryAdapter = createNoopAdapter(),
  signal?: AbortSignal
): Promise<GroupMemoryItem[]> {
  if (adapter.mode === "off") return [];
  if (!inviteCode.trim() || !isCuratedBookId(bookId)) return [];
  const cleanQuery = query.trim();
  if (!cleanQuery) return [];
  try {
    const bankId = deriveGroupBankId(inviteCode, bookId);
    const recalled = await withTimeout(
      adapter.recall(bankId, cleanQuery, MAX_RECALLED, signal),
      RECALL_TIMEOUT_MS,
      []
    );
    const now = new Date().toISOString();
    return recalled
      .map((text) => truncateText(text, MAX_MEMORY_CHARS))
      .filter(Boolean)
      .slice(0, MAX_RECALLED)
      .map((distilledArgument, index) => ({
        id: `grp-${index + 1}`,
        bookId,
        distilledArgument,
        status: "approved" as const,
        createdAt: now,
      }));
  } catch (error) {
    logMemoryError("group-recall", error);
    return [];
  }
}

export async function reflectGroupTensions(
  inviteCode: string,
  bookId: string,
  adapter: MemoryAdapter = createNoopAdapter(),
  signal?: AbortSignal
): Promise<string[]> {
  if (adapter.mode === "off") return [];
  if (!inviteCode.trim() || !isCuratedBookId(bookId)) return [];
  try {
    const bankId = deriveGroupBankId(inviteCode, bookId);
    const recalled = await withTimeout(
      adapter.recall(bankId, "main objection tension disagreement assumption", MAX_TENSION_ITEMS, signal),
      RECALL_TIMEOUT_MS,
      []
    );
    return recalled
      .map((text) => truncateText(text, MAX_TENSION_CHARS))
      .filter(Boolean)
      .slice(0, MAX_TENSION_ITEMS);
  } catch (error) {
    logMemoryError("group-tensions", error);
    return [];
  }
}
