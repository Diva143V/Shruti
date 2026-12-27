import { createHash, randomUUID } from "node:crypto";
import {
  createGroupQueueStore, createInMemoryAdapter, deriveBankId, deriveGroupBankId,
  formatRetainedStance, GroupMemoryError, MemoryOperationIdentityError, logMemoryError, nominateGroupMemory, parseGroupBankId, recalledRecord,
  type GroupMemoryNominateRequest, type MemoryAdapter, type MemoryRetainRequest,
} from "./memory.js";
import type { MemoryStore, MemoryWork } from "./memoryStore.js";

export interface MemoryWorkflowOptions {
  onGroupApproved?: (groupKey: string, bookId: string) => void;
}

export function createMemoryWorkflow(
  store: MemoryStore,
  provider: MemoryAdapter,
  options: MemoryWorkflowOptions = {}
) {
  const enabled = () => { if (provider.mode === "off") throw new GroupMemoryError("Group memory is disabled.", 503); };
  const writable = (clearing?: boolean) => { if (clearing) throw new GroupMemoryError("Memory deletion is still processing.", 409); };
  const start = (item: MemoryWork) => { item.operationId = randomUUID(); item.state = "queued"; };
  const demo = async (bank: string) => {
    const adapter = createInMemoryAdapter();
    const state = await store.read(bank);
    if (!state.clearing) for (const item of state.items.filter(item => item.state === "completed")) {
      await adapter.retain(bank, item.content, item.metadata);
    }
    return adapter;
  };
  const adapter: MemoryAdapter = {
    ...provider,
    async count(bank) { return (await store.read(bank)).items.filter(item => !item.group && item.state === "completed").length; },
    async recall(bank, query, limit, signal) {
      const state = await store.read(bank);
      if (state.clearing) return [];
      if (provider.mode === "demo") return (await demo(bank)).recall(bank, query, limit, signal);
      const results = await provider.recall(bank, query, limit, signal);
      // Extraction can expose partial records before the operation completes.
      // Only return records attributable to a completed document in our ledger,
      // and enrich missing metadata (e.g. consolidated Hindsight observations) from the ledger.
      const completedById = new Map(
        state.items.filter(item => item.state === "completed").map(item => [item.id, item])
      );
      return results.flatMap(result => {
        const record = recalledRecord(result);
        const key = record.metadata?.saveId || record.documentId || "";
        const ledgerItem = completedById.get(key);
        if (!ledgerItem) return [];
        const metadata = record.metadata
          ? { ...ledgerItem.metadata, ...record.metadata }
          : { ...ledgerItem.metadata };
        return [{ ...record, metadata }];
      });
    },
    async recent(bank, limit) { return (await demo(bank)).recent!(bank, limit); },
    async reflect(bank, query, signal) {
      if (provider.mode === "demo") return (await demo(bank)).reflect(bank, query, signal);
      return store.inspect(bank, async state => {
        if (state.clearing || !state.items.some(item => item.state === "completed")) return "";
        // Hold the bank lock while reflecting so a new submission cannot add
        // partially extracted records to the provider's reflection snapshot.
        if (state.items.some(item => item.operationId && item.state !== "completed" && item.state !== "rejected")) {
          throw new GroupMemoryError("Memory processing must finish before reflection.", 409);
        }
        return provider.reflect(bank, query, signal);
      });
    },
  };

  let running: Promise<void> | undefined;
  let timer: NodeJS.Timeout | undefined;
  let stopped = false;
  let wakePending = false;
  let idleStreak = 0;
  let errorStreak = 0;
  const BASE_POLL_MS = 2_000;
  const MAX_IDLE_POLL_MS = 30_000;
  const MAX_ERROR_POLL_MS = 60_000;

  function computeNextDelayMs(): number {
    if (errorStreak > 0) {
      const exp = Math.min(MAX_ERROR_POLL_MS, BASE_POLL_MS * 2 ** Math.min(errorStreak, 5));
      return Math.round(exp * (0.85 + Math.random() * 0.3));
    }
    if (idleStreak === 0) return BASE_POLL_MS;
    const exp = Math.min(MAX_IDLE_POLL_MS, BASE_POLL_MS * 2 ** Math.min(idleStreak, 4));
    return Math.round(exp * (0.9 + Math.random() * 0.2));
  }

  function scheduleNext(immediate = false) {
    if (stopped) return;
    const runNow = immediate || wakePending;
    wakePending = false;
    if (timer) clearTimeout(timer);
    const delay = runNow ? 0 : computeNextDelayMs();
    timer = setTimeout(() => {
      timer = undefined;
      void tick().finally(() => scheduleNext(false));
    }, delay);
    timer.unref();
  }

  async function processPending() {
    const banks = await store.pending();
    if (banks.length === 0) {
      idleStreak = Math.min(idleStreak + 1, 10);
      errorStreak = 0;
      return;
    }
    idleStreak = 0;
    let sawError = false;
    for (const bank of banks) {
      const state = await store.read(bank);
      if (state.clearing) {
        // Repeating DELETE after a crash is safe, and saves remain blocked until committed.
        try {
          await store.finishClear(bank, () => provider.clear(bank));
        } catch (error) {
          sawError = true;
          logMemoryError("clear-recovery", error);
        }
        continue;
      }
      for (const item of state.items) {
        if (item.state !== "queued" && item.state !== "submitted") continue;
        try {
          let result: "completed" | "failed" | undefined;
          if (provider.mode === "demo") result = "completed";
          else {
            if (!provider.submit || !provider.operation) throw new Error("Durable operations are unavailable");
            if (item.state === "queued") {
              // The UUID is persisted before this call. Lost responses reuse the same UUID.
              await provider.submit(bank, item.content, item.metadata, item.operationId!, item.id);
              await store.change(bank, current => {
                const work = current.items.find(entry => entry.id === item.id);
                if (work && work.operationId === item.operationId && work.state === "queued") work.state = "submitted";
              });
            }
            const status = await provider.operation(bank, item.operationId!);
            if (status === "completed") result = "completed";
            if (status === "failed" || status === "cancelled") result = "failed";
            // Missing status after acceptance is unresolved, never a new submission.
          }
          if (result) {
            let approvedBookId: string | undefined;
            await store.change(bank, current => {
              const work = current.items.find(entry => entry.id === item.id);
              if (!work || work.operationId !== item.operationId || (work.state !== "queued" && work.state !== "submitted")) return;
              work.state = result;
              if (work.group && result === "completed") {
                work.group.status = "approved";
                approvedBookId = work.group.bookId;
              }
            });
            const parsedBank = parseGroupBankId(bank);
            if (approvedBookId && parsedBank) {
              options.onGroupApproved?.(parsedBank.groupKey, approvedBookId);
            }
          }
        } catch (error) {
          sawError = true;
          logMemoryError("reconcile", error);
          if (error instanceof MemoryOperationIdentityError) await store.change(bank, current => {
            const work = current.items.find(entry => entry.id === item.id);
            if (work && work.operationId === item.operationId && work.state === "queued") work.state = "blocked";
          });
        }
      }
    }
    errorStreak = sawError ? Math.min(errorStreak + 1, 10) : 0;
  }
  const tick = () => running ??= processPending().catch(error => {
    errorStreak = Math.min(errorStreak + 1, 10);
    logMemoryError("worker", error);
  }).finally(() => { running = undefined; });
  const wake = () => {
    idleStreak = 0;
    if (stopped) return;
    if (timer) scheduleNext(true);
    else wakePending = true;
  };
  return {
    adapter,
    tick,
    start() {
      stopped = false;
      wakePending = false;
      if (!timer) scheduleNext(true);
    },
    async stop() {
      stopped = true;
      wakePending = false;
      if (timer) clearTimeout(timer);
      timer = undefined;
      await running;
      await store.close();
    },
    async save(owner: string, input: MemoryRetainRequest, idempotencyKey?: string) {
      if (provider.mode === "off") return { saved: false, reason: "off" };
      if (!input.messages.some(message => message.role === "user" && message.content.trim()) && !input.recapNote?.trim()) return { saved: false };
      if (idempotencyKey && !/^[\w-]{1,128}$/.test(idempotencyKey)) throw new GroupMemoryError("Invalid Idempotency-Key.", 400);
      const bank = deriveBankId(owner);
      const id = idempotencyKey ? createHash("sha256").update(idempotencyKey).digest("hex") : randomUUID();
      const content = formatRetainedStance(input);
      const result = await store.change(bank, state => {
        writable(state.clearing);
        const existing = state.items.find(item => item.id === id);
        if (existing) {
          if (existing.state === "blocked") throw new GroupMemoryError("Memory provider compatibility requires operator attention.", 503);
          if (existing.content !== content || existing.metadata.bookId !== input.bookId) throw new GroupMemoryError("Save identity already belongs to different debate details.", 409);
          if (existing.state === "failed") start(existing);
          return { accepted: true, saved: existing.state === "completed", queued: existing.state !== "completed" };
        }
        const item: MemoryWork = { id, content, metadata: { bookId: input.bookId, bookTitle: input.bookTitle, source: "reader-debate", saveId: id }, state: "queued" };
        start(item); state.items.push(item);
        return { accepted: true, saved: false, queued: true };
      });
      if (result.queued) wake();
      return result;
    },
    async nominate(input: GroupMemoryNominateRequest) {
      enabled();
      const group = nominateGroupMemory(input, createGroupQueueStore());
      return store.change(deriveGroupBankId(input.inviteCode, input.bookId), state => {
        state.items.push({ id: group.id, group, content: `${group.distilledArgument}${group.counterQuestion ? ` Open question: ${group.counterQuestion}` : ""}`, metadata: { bookId: group.bookId, source: "group-approved", saveId: group.id }, state: "nominated" });
        return group;
      });
    },
    async queue(code: string, book: string) {
      return (await store.read(deriveGroupBankId(code, book))).items.flatMap(item => item.group ? [{ ...item.group, ...(item.state === "blocked" ? { processing: "blocked" } : item.state === "failed" ? { processing: "failed" } : item.operationId && item.state !== "completed" ? { processing: "pending" } : {}) }] : []).reverse();
    },
    async groupRevision(code: string, book: string): Promise<string> {
      const bank = deriveGroupBankId(code, book);
      const approvedIds = (await store.read(bank)).items
        .filter(item => item.group && item.state === "completed")
        .map(item => item.id)
        .sort();
      return createHash("sha256").update(approvedIds.join(",")).digest("hex").slice(0, 12);
    },
    async groupTensions(code: string, book: string, signal?: AbortSignal): Promise<string[] | null> {
      if (provider.mode === "off") return [];
      const bank = deriveGroupBankId(code, book);
      try {
        if (provider.mode === "live") {
          const timeoutSignal = AbortSignal.timeout(8_000);
          const combined = signal ? AbortSignal.any([timeoutSignal, signal]) : timeoutSignal;
          const raw = await adapter.reflect(
            bank,
            "Return at most two short unresolved group tensions, one per line.",
            combined
          );
          if (!raw.trim()) return [];
          return raw.split(/\n+/).map(line => line.replace(/^[-*\d. ]+/, "").trim()).filter(Boolean).slice(0, 2);
        }
        return (await adapter.recent?.(bank, 2) ?? []).map(item => recalledRecord(item).text).filter(Boolean).slice(0, 2);
      } catch (error) {
        if (signal?.aborted) throw error;
        logMemoryError("group-tensions", error);
        return null;
      }
    },
    async review(code: string, book: string, id: string, decision: "approved" | "rejected") {
      enabled();
      const updated = await store.change(deriveGroupBankId(code, book), state => {
        const item = state.items.find(item => item.id === id);
        if (!item?.group) throw new GroupMemoryError("Group nomination not found.", 404);
        if (item.state !== "nominated" && item.state !== "failed") throw new GroupMemoryError("This nomination is already decided or processing.", 409);
        // Failed extraction may have partial remote records. Retry approval to reconcile it.
        if (decision === "rejected" && item.operationId) throw new GroupMemoryError("Retry the failed approval before changing its decision.", 409);
        if (decision === "approved") start(item);
        else { item.state = "rejected"; item.group.status = "rejected"; }
        return item.group;
      });
      if (decision === "approved") wake();
      return updated;
    },
    async clear(owner: string) {
      if (provider.mode === "off") return;
      const bank = deriveBankId(owner);
      await store.change(bank, state => {
        writable(state.clearing);
        if (state.items.some(item => item.state === "queued" || item.state === "submitted" || item.state === "blocked")) throw new GroupMemoryError("Wait for pending saves before clearing memory.", 409);
        state.clearing = true;
      });
      try {
        await store.finishClear(bank, () => provider.clear(bank));
      } catch (error) {
        wake();
        logMemoryError("reader-clear", error);
        throw new GroupMemoryError("Unable to clear memory right now. Deletion will retry automatically.", 502);
      }
    },
  };
}
