import assert from "node:assert/strict";
import test from "node:test";
import { createGroupQueueStore, createInMemoryAdapter, createNoopAdapter, createHindsightAdapter, getMemoryAdapter, nominateGroupMemory, listGroupMemoryQueue, reviewGroupMemory, GroupMemoryError, recallReaderMemory, reflectReaderJourney, reflectGroupTensions, clearReaderMemory, deriveBankId, type MemoryAdapter } from "./memory.js";
import { createEphemeralMemoryStore } from "./memoryStore.js";
import { createMemoryWorkflow } from "./memoryWorkflow.js";

test("failed approval stays pending and retry invalidates once", async () => {
  const queue = createGroupQueueStore();
  const item = nominateGroupMemory({ inviteCode: "test-club", bookId: "on-liberty", distilledArgument: "Liberty needs dissent" }, queue);
  const adapter = createInMemoryAdapter();
  const retain = adapter.retain;
  adapter.retain = async () => { throw new Error("private upstream details"); };
  let calls = 0;
  const approve = () => reviewGroupMemory("test-club", "on-liberty", item.id, "approved", adapter, queue, () => { calls++; });
  await assert.rejects(approve, (e: unknown) => e instanceof GroupMemoryError && e.status === 502);
  assert.equal(listGroupMemoryQueue("test-club", "on-liberty", queue)[0].status, "pending");
  assert.equal(calls, 0);
  adapter.retain = retain;
  await approve();
  assert.equal(calls, 1);
});

test("competing decisions cannot overwrite an in-flight approval", async () => {
  const queue = createGroupQueueStore();
  const item = nominateGroupMemory({ inviteCode: "test-club", bookId: "on-liberty", distilledArgument: "Liberty needs dissent" }, queue);
  let finish!: () => void;
  const adapter = createInMemoryAdapter();
  adapter.retain = () => new Promise<void>(resolve => { finish = resolve; });
  const first = reviewGroupMemory("test-club", "on-liberty", item.id, "approved", adapter, queue);
  for (const decision of ["approved", "rejected"] as const) {
    await assert.rejects(() => reviewGroupMemory("test-club", "on-liberty", item.id, decision, adapter, queue), (e: unknown) => e instanceof GroupMemoryError && e.status === 409);
  }
  assert.equal(listGroupMemoryQueue("test-club", "on-liberty", queue)[0].status, "pending");
  finish();
  assert.equal((await first).status, "approved");
});

test("nominations are bounded immutable snapshots and off-mode reviews fail", async () => {
  const queue = createGroupQueueStore();
  const input = { inviteCode: "test-club", bookId: "on-liberty", distilledArgument: "Liberty needs dissent" };
  for (const extra of [{ distilledArgument: "a".repeat(281) }, { counterQuestion: "a".repeat(201) }]) {
    assert.throws(() => nominateGroupMemory({ ...input, ...extra }, queue), GroupMemoryError);
  }
  const item = nominateGroupMemory(input, queue);
  item.status = "approved";
  assert.equal(listGroupMemoryQueue(input.inviteCode, input.bookId, queue)[0].status, "pending");
  await assert.rejects(() => reviewGroupMemory(input.inviteCode, input.bookId, item.id, "rejected", createNoopAdapter(), queue), (e: unknown) => e instanceof GroupMemoryError && e.status === 503);
});

test("recall preserves attribution and excludes unrelated records", async () => {
  const adapter = createInMemoryAdapter();
  const { deriveBankId } = await import("./memory.js");
  await adapter.retain(deriveBankId("test-owner"), "Freedom and dissent", { bookId: "on-liberty", bookTitle: "On Liberty" });
  assert.deepEqual(await adapter.recall(deriveBankId("test-owner"), "astronaut spaceship", 3), []);
  const memories = await recallReaderMemory("test-owner", "project-hail-mary", "freedom", adapter);
  assert.equal(memories[0].bookId, "on-liberty");
  assert.equal(memories[0].bookTitle, "On Liberty");
});

test("unavailable counts and failed clears produce explicit safe errors", async () => {
  const adapter = createInMemoryAdapter();
  adapter.count = async () => { throw new Error("private details"); };
  await assert.rejects(() => reflectReaderJourney("test-owner", adapter), (e: unknown) => e instanceof GroupMemoryError && e.status === 502);
  adapter.clear = async () => { throw new Error("private details"); };
  await assert.rejects(() => clearReaderMemory("test-owner", adapter), (e: unknown) => e instanceof GroupMemoryError && e.status === 502);
});

test("a blank reflection never labels a nonempty saved-debate collection as empty", async () => {
  const adapter = createInMemoryAdapter();
  adapter.count = async () => 1;
  adapter.reflect = async () => "";
  await assert.rejects(() => reflectReaderJourney("test-owner", adapter), (e: unknown) => e instanceof GroupMemoryError && e.status === 502);
});

test("reflectReaderJourney preserves GroupMemoryError 409 while writes are still pending", async () => {
  const adapter = createInMemoryAdapter();
  adapter.count = async () => 1;
  adapter.reflect = async () => { throw new GroupMemoryError("Memory processing must finish before reflection.", 409); };
  await assert.rejects(() => reflectReaderJourney("test-owner", adapter), (e: unknown) => e instanceof GroupMemoryError && e.status === 409);
});

test("REST operations use stable identity, async extraction and a token recall budget", async () => {
  const calls: { url: string; body: Record<string, unknown> }[] = [];
  const adapter = createHindsightAdapter({ baseUrl: "https://memory.example", fetchImpl: async (url, init) => {
    calls.push({ url: String(url), body: init?.body ? JSON.parse(String(init.body)) : {} });
    return Response.json(String(url).includes("/operations/") ? { status: "completed" } : String(url).endsWith("/recall") ? { results: [{ id: "fact-one", text: "Dissent", metadata: { bookId: "on-liberty" } }] } : { operation_id: "operation-one" });
  } });
  await adapter.submit!("bank", "Dissent", {}, "operation-one", "debate-one");
  assert.equal(calls[0].body.async, true);
  assert.equal(calls[0].body.operation_id, "operation-one");
  assert.equal((calls[0].body.items as { document_id: string }[])[0].document_id, "debate-one");
  assert.equal(await adapter.operation!("bank", "operation-one"), "completed");
  const result = await adapter.recall("bank", "Dissent", 3);
  assert.deepEqual(result, [{ id: "fact-one", text: "Dissent", metadata: { bookId: "on-liberty" } }]);
  assert.equal(calls[2].body.max_tokens, 480);
  assert.equal("limit" in calls[2].body, false);
});

test("recall fetch aborts on caller cancellation and its own deadline", async () => {
  const adapter = createHindsightAdapter({ baseUrl: "https://memory.example", fetchImpl: async (_url, init) => new Promise((_resolve, reject) => {
    init!.signal!.addEventListener("abort", () => reject(init!.signal!.reason), { once: true });
  }) });
  const controller = new AbortController();
  const first = adapter.recall("bank", "query", 3, controller.signal);
  controller.abort();
  await assert.rejects(first, { name: "AbortError" });
  const keepAlive = setTimeout(() => {}, 4000);
  try { await assert.rejects(adapter.recall("bank", "query", 3), { name: "TimeoutError" }); }
  finally { clearTimeout(keepAlive); }
});

test("live tensions use reflection and rotated credentials create a fresh adapter", async () => {
  let called = false;
  const adapter = { ...createInMemoryAdapter(), mode: "live" as const, reflect: async () => { called = true; return `- ${"x".repeat(240)}\n- Another tension\n- Excess tension`; } };
  const result = await reflectGroupTensions("test-club", "on-liberty", adapter);
  assert.equal(called, true);
  assert.equal(result.length, 2);
  assert.ok(result.every(item => item.length <= 200));
  const config = { hindsightMode: "live" as const, hindsightApiUrl: "https://memory.example", hindsightApiKey: "synthetic-one" };
  assert.notEqual(getMemoryAdapter(config), getMemoryAdapter({ ...config, hindsightApiKey: "synthetic-two" }));
});

test("bank and queue bounds preserve existing records", async () => {
  const adapter = createInMemoryAdapter();
  for (let i = 0; i < 500; i++) await adapter.retain(`bank-${i}`, "Liberty");
  await assert.rejects(() => adapter.retain("bank-extra", "Liberty"), (e: unknown) => e instanceof GroupMemoryError && e.status === 429);
  assert.equal(await adapter.count!("bank-0"), 1);
  const queue = createGroupQueueStore();
  for (let i = 0; i < 100; i++) nominateGroupMemory({ inviteCode: "test-club", bookId: "on-liberty", distilledArgument: `Argument ${i}` }, queue);
  assert.throws(() => nominateGroupMemory({ inviteCode: "test-club", bookId: "on-liberty", distilledArgument: "Excess" }, queue), (e: unknown) => e instanceof GroupMemoryError && e.status === 429);
  assert.equal(listGroupMemoryQueue("test-club", "on-liberty", queue).length, 100);
});

test("Hindsight recall attributes metadata:null observations via document_id and enriches bookTitle from ledger", async () => {
  const owner = "owner-doc-id-test";
  const bankId = deriveBankId(owner);
  let capturedDocId = "";
  const provider: MemoryAdapter = {
    mode: "live",
    async submit(_bank, _content, _meta, _opId, docId) {
      capturedDocId = docId;
    },
    async operation() {
      return "completed";
    },
    async retain() {},
    async recall() {
      // Simulates Hindsight Cloud consolidated observation (metadata: null, document_id present)
      return [
        { id: "obs-1", documentId: capturedDocId, text: "Reader challenged utilitarianism." },
        { id: "obs-untracked", documentId: "other-doc", text: "Should be excluded." },
      ];
    },
    async reflect() { return ""; },
    async clear() {},
  };
  const workflow = createMemoryWorkflow(createEphemeralMemoryStore(), provider);
  await workflow.save(owner, {
    bookId: "on-liberty",
    bookTitle: "On Liberty",
    thesis: "Harm principle",
    messages: [{ role: "user", content: "Utilitarianism misses minority rights." }],
  }, "idem-doc-id");
  await workflow.tick();
  assert.equal(await workflow.adapter.count!(bankId), 1);

  const recalled = await recallReaderMemory(owner, "on-liberty", "utilitarianism", workflow.adapter);
  assert.equal(recalled.length, 1);
  assert.equal(recalled[0].bookId, "on-liberty");
  assert.equal(recalled[0].bookTitle, "On Liberty");
  assert.equal(recalled[0].text, "Reader challenged utilitarianism.");
});

test("Hindsight adapter maps document_id from recall and treats 404 on clear as success", async () => {
  const adapter = createHindsightAdapter({
    baseUrl: "https://memory.example",
    apiKey: "synthetic",
    fetchImpl: async (_url, init) => {
      if (init?.method === "DELETE") {
        return new Response(null, { status: 404 });
      }
      return new Response(
        JSON.stringify({
          results: [{ id: "r1", text: "Saved fact", document_id: "doc-abc", metadata: null }],
        }),
        { status: 200, headers: { "Content-Type": "application/json" } }
      );
    },
  });
  const recalled = await adapter.recall("bank-1", "fact", 3);
  assert.equal(recalled.length, 1);
  const first = recalled[0] as { documentId?: string; metadata?: Record<string, string> };
  assert.equal(first.documentId, "doc-abc");
  assert.equal(first.metadata, undefined);
  await assert.doesNotReject(() => adapter.clear("missing-bank"));
});
