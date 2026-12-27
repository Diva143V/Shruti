import assert from "node:assert/strict";
import test from "node:test";
import { PGlite } from "@electric-sql/pglite";
import { createSqlMemoryStore } from "./memoryStore.js";
import { createMemoryWorkflow } from "./memoryWorkflow.js";
import { createInMemoryAdapter, deriveBankId, GroupMemoryError, MemoryOperationIdentityError, type MemoryAdapter } from "./memory.js";

async function fixture() {
  const db = new PGlite();
  const store = await createSqlMemoryStore({
    query: async (sql, params) => db.query(sql, params),
    transaction: async callback => db.transaction(tx => callback({ query: async (sql, params) => tx.query(sql, params) })),
  });
  let status = "processing";
  const operations: string[] = [];
  const provider: MemoryAdapter = { ...createInMemoryAdapter(), mode: "live",
    submit: async (_bank, _content, _metadata, operation) => { operations.push(operation); },
    operation: async () => status as "processing" | "completed" | "failed",
  };
  return { db, store, provider, operations, status: (next: string) => { status = next; } };
}
const nomination = { inviteCode: "sample-club", bookId: "on-liberty", distilledArgument: "Liberty needs dissent" };
const saved = { bookId: "on-liberty", bookTitle: "On Liberty", thesis: "Harm principle", messages: [{ role: "user" as const, content: "Freedom requires dissent" }] };

test("processing approvals survive service restart and become approved only on completion", async t => {
  const f = await fixture(); t.after(() => f.db.close());
  let workflow = createMemoryWorkflow(f.store, f.provider);
  const item = await workflow.nominate(nomination);
  await workflow.review(nomination.inviteCode, nomination.bookId, item.id, "approved");
  await assert.rejects(() => workflow.review(nomination.inviteCode, nomination.bookId, item.id, "rejected"), (e: unknown) => e instanceof GroupMemoryError && e.status === 409);
  await workflow.tick();
  assert.equal((await workflow.queue(nomination.inviteCode, nomination.bookId))[0].status, "pending");
  assert.equal(f.operations.length, 1);
  workflow = createMemoryWorkflow(f.store, f.provider);
  f.status("completed");
  await workflow.tick();
  assert.equal((await workflow.queue(nomination.inviteCode, nomination.bookId))[0].status, "approved");
  assert.equal(f.operations.length, 1);
});

test("intent survives a restart before submission and lost acknowledgements reuse the operation", async t => {
  const f = await fixture(); t.after(() => f.db.close());
  let workflow = createMemoryWorkflow(f.store, f.provider);
  const item = await workflow.nominate(nomination);
  await workflow.review(nomination.inviteCode, nomination.bookId, item.id, "approved");
  const submit = f.provider.submit!;
  f.provider.submit = async (...args) => { await submit(...args); throw new Error("lost acknowledgement"); };
  workflow = createMemoryWorkflow(f.store, f.provider);
  await workflow.tick();
  f.provider.submit = submit;
  workflow = createMemoryWorkflow(f.store, f.provider);
  await workflow.tick();
  assert.equal(f.operations.length, 2);
  assert.equal(f.operations[0], f.operations[1]);
});

test("saved debates count once, retries reuse identity, and clears cannot race pending writes", async t => {
  const f = await fixture(); t.after(() => f.db.close());
  const workflow = createMemoryWorkflow(f.store, f.provider);
  await workflow.save("owner-test", saved, "journal-entry-one");
  await workflow.save("owner-test", saved, "journal-entry-one");
  assert.equal(await workflow.adapter.count!(deriveBankId("owner-test")), 0);
  await assert.rejects(() => workflow.clear("owner-test"), (e: unknown) => e instanceof GroupMemoryError && e.status === 409);
  await workflow.tick();
  f.status("completed");
  await workflow.tick();
  await workflow.save("owner-test", saved, "journal-entry-one");
  assert.equal(await workflow.adapter.count!(deriveBankId("owner-test")), 1);
  assert.equal(f.operations.length, 1);
  await workflow.clear("owner-test");
  assert.equal(await workflow.adapter.count!(deriveBankId("owner-test")), 0);
});

test("failed provider processing permits explicit retry with a new operation and same document", async t => {
  const f = await fixture(); t.after(() => f.db.close());
  const workflow = createMemoryWorkflow(f.store, f.provider);
  const item = await workflow.nominate(nomination);
  await workflow.review(nomination.inviteCode, nomination.bookId, item.id, "approved");
  await workflow.tick();
  f.status("failed"); await workflow.tick();
  assert.equal((await workflow.queue(nomination.inviteCode, nomination.bookId))[0].status, "pending");
  await workflow.review(nomination.inviteCode, nomination.bookId, item.id, "approved");
  f.status("completed"); await workflow.tick(); await workflow.tick();
  assert.notEqual(f.operations[0], f.operations[1]);
  assert.equal((await workflow.queue(nomination.inviteCode, nomination.bookId))[0].status, "approved");
});

test("missing accepted operation status stays pending without a new ingestion", async t => {
  const f = await fixture(); t.after(() => f.db.close());
  const workflow = createMemoryWorkflow(f.store, f.provider);
  await workflow.save("owner-test", saved, "journal-one");
  await workflow.tick();
  f.status("missing");
  const restarted = createMemoryWorkflow(f.store, f.provider);
  await restarted.tick(); await restarted.tick();
  assert.equal(f.operations.length, 1);
  assert.equal(await restarted.adapter.count!(deriveBankId("owner-test")), 0);
});

test("a provider that rejects stable operation identity is not automatically resubmitted", async t => {
  const f = await fixture(); t.after(() => f.db.close());
  let submissions = 0;
  f.provider.submit = async () => { submissions++; throw new MemoryOperationIdentityError(); };
  const first = createMemoryWorkflow(f.store, f.provider);
  await first.save("owner-test", saved, "journal-one");
  await first.tick();
  const restarted = createMemoryWorkflow(f.store, f.provider);
  await restarted.tick();
  assert.equal(submissions, 1);
  await assert.rejects(() => restarted.save("owner-test", saved, "journal-one"), (e: unknown) => e instanceof GroupMemoryError && e.status === 503);
  await assert.rejects(() => restarted.clear("owner-test"), (e: unknown) => e instanceof GroupMemoryError && e.status === 409);
});

test("completion is reconciled when the local commit fails after provider success", async t => {
  const f = await fixture(); t.after(() => f.db.close());
  let rejectCompletion = false;
  const flakyStore = { ...f.store, change: (async (bank, update) => f.store.change(bank, state => {
    const result = update(state);
    if (rejectCompletion && state.items.some(item => item.state === "completed")) throw new Error("simulated database interruption");
    return result;
  })) as typeof f.store.change };
  const workflow = createMemoryWorkflow(flakyStore, f.provider);
  await workflow.save("owner-test", saved, "journal-one");
  await workflow.tick();
  f.status("completed"); rejectCompletion = true;
  await workflow.tick();
  assert.equal(await workflow.adapter.count!(deriveBankId("owner-test")), 0);
  const restarted = createMemoryWorkflow(f.store, f.provider);
  await restarted.tick();
  assert.equal(await restarted.adapter.count!(deriveBankId("owner-test")), 1);
  assert.equal(f.operations.length, 1);
});

test("multiple workflow instances serialize review decisions in SQL", async t => {
  const f = await fixture(); t.after(() => f.db.close());
  const first = createMemoryWorkflow(f.store, f.provider);
  const second = createMemoryWorkflow(f.store, f.provider);
  const item = await first.nominate(nomination);
  const results = await Promise.allSettled([
    first.review(nomination.inviteCode, nomination.bookId, item.id, "approved"),
    second.review(nomination.inviteCode, nomination.bookId, item.id, "rejected"),
  ]);
  assert.equal(results.filter(result => result.status === "fulfilled").length, 1);
  assert.equal(results.filter(result => result.status === "rejected").length, 1);
});

test("failed deletion survives restart and is retried before new saves", async t => {
  const f = await fixture(); t.after(() => f.db.close());
  const workflow = createMemoryWorkflow(f.store, f.provider);
  f.provider.clear = async () => { throw new Error("simulated failure"); };
  await assert.rejects(() => workflow.clear("owner-test"));
  await assert.rejects(() => workflow.save("owner-test", saved, "journal-one"), (e: unknown) => e instanceof GroupMemoryError && e.status === 409);
  f.provider.clear = async () => {};
  const restarted = createMemoryWorkflow(f.store, f.provider);
  await restarted.tick();
  await restarted.save("owner-test", saved, "journal-one");
});

test("live reflection holds a database snapshot until it completes before accepting another save", async t => {
  const f = await fixture(); t.after(() => f.db.close());
  const first = createMemoryWorkflow(f.store, f.provider);
  const second = createMemoryWorkflow(f.store, f.provider);
  await first.save("owner-test", saved, "journal-one");
  f.status("completed"); await first.tick();
  let begin!: () => void;
  let finish!: () => void;
  const started = new Promise<void>(resolve => { begin = resolve; });
  const finished = new Promise<void>(resolve => { finish = resolve; });
  f.provider.reflect = async () => { begin(); await finished; return "Only completed stances"; };
  const reflection = first.adapter.reflect(deriveBankId("owner-test"), "evolution");
  await started;
  let accepted = false;
  const pendingSave = second.save("owner-test", saved, "journal-two").then(() => { accepted = true; });
  try {
    await new Promise(resolve => setTimeout(resolve, 30));
    assert.equal(accepted, false);
    assert.equal(f.operations.length, 1);
  } finally { finish(); }
  assert.equal(await reflection, "Only completed stances");
  await pendingSave;
  assert.equal(accepted, true);
});

test("onGroupApproved fires only after durable completion and skips failed or pending items", async t => {
  const f = await fixture(); t.after(() => f.db.close());
  const events: { groupKey: string; bookId: string }[] = [];
  const workflow = createMemoryWorkflow(f.store, f.provider, {
    onGroupApproved: (groupKey, bookId) => { events.push({ groupKey, bookId }); },
  });
  const item = await workflow.nominate(nomination);
  await workflow.review(nomination.inviteCode, nomination.bookId, item.id, "approved");
  await workflow.tick();
  assert.equal(events.length, 0);
  f.status("failed");
  await workflow.tick();
  assert.equal(events.length, 0);
  await workflow.review(nomination.inviteCode, nomination.bookId, item.id, "approved");
  f.status("completed");
  await workflow.tick();
  await workflow.tick();
  assert.equal(events.length, 1);
  assert.equal(events[0].bookId, "on-liberty");
  assert.match(events[0].groupKey, /^[a-f0-9]{16}$/);
});

test("wake() arriving while a tick is in flight triggers an immediate follow-up tick via wakePending", async (t) => {
  const f = await fixture();
  t.after(() => f.db.close());

  let pendingCalls = 0;
  let releaseFirstTick!: () => void;
  let firstTickEntered!: () => void;
  let secondTickEntered!: () => void;

  const firstEnteredPromise = new Promise<void>((resolve) => {
    firstTickEntered = resolve;
  });
  const firstReleasePromise = new Promise<void>((resolve) => {
    releaseFirstTick = resolve;
  });
  const secondEnteredPromise = new Promise<void>((resolve) => {
    secondTickEntered = resolve;
  });

  const wrappedStore = {
    ...f.store,
    pending: async () => {
      pendingCalls += 1;
      if (pendingCalls === 1) {
        firstTickEntered();
        await firstReleasePromise;
        return [];
      }
      if (pendingCalls === 2) {
        secondTickEntered();
      }
      return f.store.pending();
    },
  };

  const workflow = createMemoryWorkflow(wrappedStore, f.provider);
  workflow.start();
  t.after(() => workflow.stop());

  await firstEnteredPromise;
  // Save while the first tick is paused inside pending() so timer is undefined and wakePending latches.
  await workflow.save("owner-wake", saved, "wake-pending-key");
  // Release first tick: scheduleNext(false) must observe wakePending and immediately invoke tick #2.
  releaseFirstTick();

  const startedAt = Date.now();
  await Promise.race([
    secondEnteredPromise,
    new Promise<never>((_, reject) =>
      setTimeout(() => reject(new Error("wakePending did not trigger immediate follow-up tick")), 1_000)
    ),
  ]);
  const elapsedMs = Date.now() - startedAt;
  assert.ok(elapsedMs < 800, `Expected immediate follow-up tick (<800ms), got ${elapsedMs}ms`);
  assert.ok(pendingCalls >= 2);
});
