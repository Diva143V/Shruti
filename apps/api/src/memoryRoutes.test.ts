import assert from "node:assert/strict";
import test from "node:test";
import type { AddressInfo } from "node:net";
import { createApp } from "./app.js";
import { loadConfig } from "./config.js";
import { createInMemoryAdapter, createNoopAdapter } from "./memory.js";
import { createMemoryWorkflow } from "./memoryWorkflow.js";
import { createEphemeralMemoryStore } from "./memoryStore.js";

async function fixture(t: test.TestContext, off = false) {
  const provider = off ? createNoopAdapter() : createInMemoryAdapter();
  const workflow = createMemoryWorkflow(createEphemeralMemoryStore(), provider);
  const config = loadConfig({ HINDSIGHT_MODE: off ? "off" : "demo", SARVAM_MODE: "demo" });
  const server = createApp(config, workflow).listen(0, "127.0.0.1");
  await new Promise<void>(resolve => server.once("listening", resolve));
  t.after(async () => { server.closeAllConnections(); await new Promise<void>(resolve => server.close(() => resolve())); await workflow.stop(); });
  const url = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  const request = (path: string, body?: unknown, method = body ? "POST" : "GET", owner = "a") => fetch(url + path, {
    method, headers: { "Content-Type": "application/json", Cookie: `book_tale_owner=${owner.repeat(64)}`, "X-Group-Code": "test-club", "Idempotency-Key": "journal-one" },
    ...(body ? { body: JSON.stringify(body) } : {}),
  });
  return { workflow, provider, request };
}
const nomination = { inviteCode: "test-club", bookId: "on-liberty", distilledArgument: "Freedom requires dissent" };
const save = { bookId: "on-liberty", bookTitle: "On Liberty", thesis: "Harm principle", messages: [{ role: "user", content: "Freedom requires dissent" }] };

test("HTTP save acknowledges queued work, counts confirmed debates, and isolates deletion", async t => {
  const f = await fixture(t);
  const pending = await f.request("/api/memory/retain", save);
  assert.equal(pending.status, 202);
  assert.deepEqual(await pending.json(), { accepted: true, saved: false, queued: true });
  assert.equal((await (await f.request("/api/memory/reflect")).json()).memoryCount, 0);
  assert.equal((await f.request("/api/memory", undefined, "DELETE")).status, 409);
  await f.request("/api/memory/retain", save, "POST", "b");
  await f.workflow.tick();
  await f.request("/api/memory/retain", save);
  assert.equal((await (await f.request("/api/memory/reflect")).json()).memoryCount, 1);
  assert.equal((await f.request("/api/memory", undefined, "DELETE")).status, 200);
  assert.equal((await (await f.request("/api/memory/reflect")).json()).memoryCount, 0);
  assert.equal((await (await f.request("/api/memory/reflect", undefined, "GET", "b")).json()).memoryCount, 1);
});

test("HTTP group validation, completion boundary and digest contract", async t => {
  const f = await fixture(t);
  assert.equal((await f.request("/api/groups/nominate", { ...nomination, distilledArgument: "a".repeat(281) })).status, 400);
  const item = await (await f.request("/api/groups/nominate", nomination)).json();
  const reviewed = await f.request("/api/groups/on-liberty/review", { inviteCode: nomination.inviteCode, itemId: item.id, decision: "approved" });
  assert.equal(reviewed.status, 202);
  assert.equal((await reviewed.json()).status, "pending");
  await f.workflow.tick();
  assert.equal((await (await f.request("/api/groups/on-liberty/queue")).json()).items[0].status, "approved");
  const digest = await f.request("/api/groups/on-liberty/digest");
  assert.equal(digest.status, 200);
  assert.equal("groupTensions" in await digest.json(), false);
  assert.equal((await f.request("/api/groups/unknown-slug/digest")).status, 404);
  assert.equal((await f.request("/api/groups/123e4567-e89b-12d3-a456-426614174000/digest")).status, 400);
  assert.equal((await f.request("/api/groups/on-liberty/recall?q=test")).status, 404);
});

test("HTTP off mode, empty retain and safe deletion errors", async t => {
  const off = await fixture(t, true);
  assert.deepEqual(await (await off.request("/api/memory/retain", save)).json(), { saved: false, reason: "off" });
  assert.equal((await off.request("/api/groups/nominate", nomination)).status, 503);
  assert.equal((await off.request("/api/groups/on-liberty/review", { inviteCode: nomination.inviteCode, itemId: "test-id", decision: "approved" })).status, 503);
  const f = await fixture(t);
  assert.deepEqual(await (await f.request("/api/memory/retain", { ...save, messages: [] })).json(), { saved: false });
  f.provider.clear = async () => { throw new Error("PRIVATE UPSTREAM DETAILS"); };
  const cleared = await f.request("/api/memory", undefined, "DELETE");
  assert.equal(cleared.status, 502);
  assert.ok(!(await cleared.text()).includes("PRIVATE"));
});

test("HTTP debate echoes recalled reader/group memories and POST /api/recap validates input", async t => {
  const f = await fixture(t);
  await f.request("/api/memory/retain", save);
  const item = await (await f.request("/api/groups/nominate", nomination)).json();
  await f.request("/api/groups/on-liberty/review", {
    inviteCode: nomination.inviteCode,
    itemId: item.id,
    decision: "approved",
  });
  await f.workflow.tick();

  const debateRes = await f.request("/api/debate", {
    bookId: "on-liberty",
    groupCode: nomination.inviteCode,
    messages: [{ role: "user", content: "Why does freedom require dissent?" }],
  });
  assert.equal(debateRes.status, 200);
  const debateBody = await debateRes.json();
  assert.ok(Array.isArray(debateBody.recalledMemories) && debateBody.recalledMemories.length >= 1);
  assert.ok(Array.isArray(debateBody.groupMemories) && debateBody.groupMemories.length >= 1);

  assert.equal((await f.request("/api/recap", { bookId: "on-liberty", messages: [] })).status, 400);
  assert.equal(
    (await f.request("/api/recap", { bookId: "unknown-slug", messages: save.messages })).status,
    404
  );
  const recapRes = await f.request("/api/recap", { bookId: "on-liberty", messages: save.messages });
  assert.equal(recapRes.status, 200);
  const recapBody = await recapRes.json();
  assert.equal(recapBody.mode, "demo");
  assert.match(recapBody.readerPosition, /Freedom requires dissent/i);
  assert.ok(recapBody.openQuestion.endsWith("?"));
});
