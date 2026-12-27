import { randomUUID } from "node:crypto";
import { truncateText } from "./adapters/inMemory.js";
import { createNoopAdapter } from "./adapters/noop.js";
import { deriveGroupBankId, deriveGroupHash, isCuratedBookId } from "./bankIds.js";
import {
  GroupMemoryError,
  MAX_MEMORY_CHARS,
  MAX_RECALLED,
  MAX_TENSION_CHARS,
  MAX_TENSION_ITEMS,
  RECALL_TIMEOUT_MS,
  REFLECT_TIMEOUT_MS,
  combineSignals,
  logMemoryError,
  recalledRecord,
  withTimeout,
  type GroupMemoryItem,
  type GroupMemoryNominateRequest,
  type MemoryAdapter,
} from "./errors.js";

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
  if (
    input.distilledArgument.trim().length > 280 ||
    (input.counterQuestion?.trim().length ?? 0) > 200
  ) {
    throw new GroupMemoryError(
      "Argument must be at most 280 characters and question at most 200.",
      400
    );
  }
  if (!queue.has(key) && queue.size >= 500) {
    throw new GroupMemoryError("Group queue capacity reached.", 429);
  }
  if ((queue.get(key)?.length ?? 0) >= 100) {
    throw new GroupMemoryError("Group queue capacity reached.", 429);
  }
  const distilled = input.distilledArgument.trim();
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
  return { ...item };
}

export function listGroupMemoryQueue(
  inviteCode: string,
  bookId: string,
  queue: GroupQueueStore = defaultGroupQueue
): GroupMemoryItem[] {
  const { key } = queueKey(inviteCode, bookId);
  return (queue.get(key) ?? [])
    .map((item) => ({ ...item }))
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
}

const reviewing = new WeakSet<GroupMemoryItem>();

/** Compatibility/demo helper. HTTP approvals must use the durable memory workflow. */
export async function reviewGroupMemory(
  inviteCode: string,
  bookId: string,
  itemId: string,
  decision: "approved" | "rejected",
  adapter: MemoryAdapter = createNoopAdapter(),
  queue: GroupQueueStore = defaultGroupQueue,
  onApproved?: (groupHash: string, approvedBookId: string) => void
): Promise<GroupMemoryItem> {
  if (adapter.mode === "off") throw new GroupMemoryError("Group memory is disabled.", 503);
  const { groupHash, key } = queueKey(inviteCode, bookId);
  const items = queue.get(key) ?? [];
  const item = items.find((entry) => entry.id === itemId);
  if (!item) {
    throw new GroupMemoryError("Group nomination not found.", 404);
  }
  if (item.status !== "pending" || reviewing.has(item)) {
    throw new GroupMemoryError(`This nomination was already ${item.status}.`, 409);
  }
  reviewing.add(item);
  try {
    if (decision === "approved") {
      const bankId = deriveGroupBankId(inviteCode, bookId);
      const content = item.counterQuestion
        ? `${item.distilledArgument} Open question: ${item.counterQuestion}`
        : item.distilledArgument;
      try {
        await adapter.retain(bankId, truncateText(content, 500), {
          bookId,
          source: "group-approved",
          saveId: item.id,
          createdAt: item.createdAt,
        });
      } catch (error) {
        logMemoryError("group-retain", error);
        throw new GroupMemoryError("Unable to store group memory right now.", 502);
      }
      item.status = "approved";
      onApproved?.(groupHash, bookId);
    }
    item.status = decision;
    return { ...item };
  } finally {
    reviewing.delete(item);
  }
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
      adapter.recall(bankId, cleanQuery, MAX_RECALLED, combineSignals(RECALL_TIMEOUT_MS, signal)),
      RECALL_TIMEOUT_MS,
      []
    );
    const now = new Date().toISOString();
    return recalled
      .map((text) => truncateText(recalledRecord(text).text, MAX_MEMORY_CHARS))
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
    const texts =
      adapter.mode === "live"
        ? (
            await withTimeout(
              adapter.reflect(
                bankId,
                "Return at most two short unresolved group tensions, one per line.",
                combineSignals(REFLECT_TIMEOUT_MS, signal)
              ),
              REFLECT_TIMEOUT_MS,
              ""
            )
          ).split(/\n+/)
        : (await adapter.recent?.(bankId, MAX_TENSION_ITEMS) ?? []).map(
            (item) => recalledRecord(item).text
          );
    return texts
      .map((text) => truncateText(text.replace(/^[-*\d. ]+/, ""), MAX_TENSION_CHARS))
      .filter(Boolean)
      .slice(0, MAX_TENSION_ITEMS);
  } catch (error) {
    logMemoryError("group-tensions", error);
    return [];
  }
}
