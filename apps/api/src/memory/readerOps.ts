import { createNoopAdapter } from "./adapters/noop.js";
import { truncateText } from "./adapters/inMemory.js";
import { deriveBankId } from "./bankIds.js";
import {
  GroupMemoryError,
  MAX_RECALLED,
  RECALL_TIMEOUT_MS,
  REFLECT_TIMEOUT_MS,
  combineSignals,
  logMemoryError,
  recalledRecord,
  withTimeout,
  type MemoryAdapter,
  type MemoryReflectionResponse,
  type MemoryRetainRequest,
  type ReaderMemory,
} from "./errors.js";

export function formatRetainedStance(input: MemoryRetainRequest): string {
  const userTurns = input.messages
    .filter((message) => message.role === "user")
    .map((message) => message.content.replace(/\s+/g, " ").trim())
    .filter(Boolean);
  const parts: string[] = [
    `Book: ${input.bookTitle}.`,
    `Thesis: ${truncateText(input.thesis, 100)}.`,
  ];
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
      adapter.recall(bankId, cleanQuery, MAX_RECALLED, combineSignals(RECALL_TIMEOUT_MS, signal)),
      RECALL_TIMEOUT_MS,
      []
    );
    return items
      .map(recalledRecord)
      .filter((item) => item.text.trim())
      .slice(0, MAX_RECALLED)
      .map((item) => ({
        text: truncateText(item.text),
        ...(item.id ? { id: item.id } : {}),
        ...(item.metadata?.bookId ? { bookId: item.metadata.bookId } : {}),
        ...(item.metadata?.bookTitle ? { bookTitle: item.metadata.bookTitle } : {}),
      }));
  } catch (error) {
    logMemoryError("recall", error);
    return [];
  }
}

/** Compatibility/demo helper. HTTP writes must use the durable memory workflow. */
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
    if (!adapter.count) throw new Error("Saved-debate count unavailable");
    memoryCount = await adapter.count(bankId);
    if (memoryCount === 0) {
      return {
        mode: adapter.mode,
        text: "No saved debate stances yet. Save a debate to start building your cross-book reflection.",
        memoryCount: 0,
        generatedAt,
      };
    }
    if (!Number.isSafeInteger(memoryCount) || memoryCount < 0) {
      throw new Error("Invalid saved-debate count");
    }
    const text = await withTimeout(
      adapter.reflect(
        bankId,
        "Summarize how this reader's arguments, recurring tensions, and stances have evolved across books in 2 to 4 concise sentences.",
        combineSignals(REFLECT_TIMEOUT_MS, signal)
      ),
      REFLECT_TIMEOUT_MS,
      ""
    );
    if (!text.trim()) throw new Error("Reflection unavailable for saved debates");
    return {
      mode: adapter.mode,
      text: truncateText(text, 700),
      memoryCount,
      generatedAt,
    };
  } catch (error) {
    if (error instanceof GroupMemoryError) throw error;
    logMemoryError("reflect", error);
    throw new GroupMemoryError("Unable to synthesize or count saved debate memory right now.", 502);
  }
}

export async function clearReaderMemory(
  owner: string,
  adapter: MemoryAdapter = createNoopAdapter()
): Promise<void> {
  if (adapter.mode === "off") return;
  const bankId = deriveBankId(owner);
  try {
    await adapter.clear(bankId);
  } catch (error) {
    logMemoryError("reader-clear", error);
    throw new GroupMemoryError("Unable to clear reader memory right now.", 502);
  }
}
