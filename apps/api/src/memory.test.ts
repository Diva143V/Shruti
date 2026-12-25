import test from "node:test";
import assert from "node:assert/strict";
import {
  GroupMemoryError,
  clearReaderMemory,
  createGroupQueueStore,
  createHindsightAdapter,
  createInMemoryAdapter,
  deriveBankId,
  deriveGroupBankId,
  deriveGroupHash,
  listGroupMemoryQueue,
  nominateGroupMemory,
  parseGroupBankId,
  recallGroupMemory,
  recallReaderMemory,
  reflectGroupTensions,
  reflectReaderJourney,
  retainDebateMemory,
  reviewGroupMemory,
  type MemoryAdapter,
} from "./memory.js";

test("deriveBankId and deriveGroupBankId are deterministic, isolated, and never leak raw secrets", () => {
  const ownerA = "a".repeat(64);
  const ownerB = "b".repeat(64);
  const bankA1 = deriveBankId(ownerA);
  const bankA2 = deriveBankId(ownerA);
  const bankB = deriveBankId(ownerB);

  assert.equal(bankA1, bankA2);
  assert.notEqual(bankA1, bankB);
  assert.ok(bankA1.startsWith("book-tale-"));
  assert.ok(!bankA1.includes(ownerA));

  const code1 = "Sunday-Club-42";
  const code2 = "  sunday-club-42  ";
  assert.equal(deriveGroupHash(code1), deriveGroupHash(code2));
  const grp1 = deriveGroupBankId(code1, "on-liberty");
  const grp2 = deriveGroupBankId(code2, "on-liberty");
  const grpOtherBook = deriveGroupBankId(code1, "project-hail-mary");
  assert.equal(grp1, grp2);
  assert.notEqual(grp1, grpOtherBook);
  assert.ok(!grp1.toLowerCase().includes("sunday-club-42"));
  assert.deepEqual(parseGroupBankId(grp1), {
    groupKey: deriveGroupHash(code1),
    bookId: "on-liberty",
  });
  assert.equal(parseGroupBankId("book-tale-grp-bad-on-liberty"), undefined);
  assert.equal(parseGroupBankId(bankA1), undefined);
});

test("deriveGroupBankId and nominateGroupMemory reject uploaded PDF UUIDs", () => {
  const pdfUuid = "123e4567-e89b-12d3-a456-426614174000";
  assert.throws(
    () => deriveGroupBankId("club-1", pdfUuid),
    (error: unknown) => error instanceof GroupMemoryError && error.status === 400
  );
  assert.throws(
    () =>
      nominateGroupMemory(
        {
          inviteCode: "club-1",
          bookId: pdfUuid,
          distilledArgument: "Should never enter a shared group bank.",
        },
        createGroupQueueStore()
      ),
    (error: unknown) => error instanceof GroupMemoryError && error.status === 400
  );
});

test("recallReaderMemory and recallGroupMemory cap at 3 items / 280 chars and survive errors/timeouts", async () => {
  const longText = "Liberty ".repeat(80);
  const verboseAdapter: MemoryAdapter = {
    mode: "demo",
    async retain() {},
    async recall() {
      return [longText, "Item 2", "Item 3", "Item 4 should be dropped"];
    },
    async reflect() {
      return "";
    },
    async clear() {},
  };

  const reader = await recallReaderMemory("owner-1", "on-liberty", "freedom", verboseAdapter);
  assert.equal(reader.length, 3);
  assert.ok(reader[0].text.length <= 280);

  const group = await recallGroupMemory("club-1", "on-liberty", "freedom", verboseAdapter);
  assert.equal(group.length, 3);
  assert.ok(group[0].distilledArgument.length <= 280);
  assert.equal(group[0].status, "approved");

  const failingAdapter: MemoryAdapter = {
    mode: "live",
    async retain() {},
    async recall() {
      throw new Error("Simulated upstream failure");
    },
    async reflect() {
      throw new Error("Simulated reflect failure");
    },
    async clear() {},
  };
  assert.deepEqual(
    await recallReaderMemory("owner-1", "on-liberty", "freedom", failingAdapter),
    []
  );
  assert.deepEqual(
    await recallGroupMemory("club-1", "on-liberty", "freedom", failingAdapter),
    []
  );
  assert.deepEqual(await reflectGroupTensions("club-1", "on-liberty", failingAdapter), []);

  const slowAdapter: MemoryAdapter = {
    mode: "live",
    async retain() {},
    async recall() {
      await new Promise((resolve) => setTimeout(resolve, 3_500).unref());
      return ["Too late"];
    },
    async reflect() {
      return "";
    },
    async clear() {},
  };
  const started = Date.now();
  const timedOut = await recallReaderMemory("owner-1", "on-liberty", "freedom", slowAdapter);
  assert.deepEqual(timedOut, []);
  assert.ok(Date.now() - started < 3_200);
});

test("retainDebateMemory stores only user messages and recapNote (excludes assistant prose)", async () => {
  const captured: string[] = [];
  const spyAdapter: MemoryAdapter = {
    mode: "demo",
    async retain(_bankId, content) {
      captured.push(content);
    },
    async recall() {
      return [];
    },
    async reflect() {
      return "";
    },
    async clear() {},
  };

  await retainDebateMemory(
    "owner-1",
    {
      bookId: "on-liberty",
      bookTitle: "On Liberty",
      thesis: "Individual freedom should be limited only to prevent harm to others.",
      messages: [
        { role: "user", content: "Seatbelts protect society from medical costs." },
        { role: "assistant", content: "SECRET_ASSISTANT_PROSE_MUST_NOT_BE_STORED" },
        { role: "user", content: "Algorithmic feeds amplify harm faster than debate." },
      ],
      recapNote: "Still undecided on speech limits.",
    },
    spyAdapter
  );

  assert.equal(captured.length, 1);
  assert.ok(captured[0].includes("Seatbelts protect society"));
  assert.ok(captured[0].includes("Algorithmic feeds amplify harm"));
  assert.ok(captured[0].includes("Still undecided on speech limits."));
  assert.ok(!captured[0].includes("SECRET_ASSISTANT_PROSE_MUST_NOT_BE_STORED"));
});

test("group review gate blocks pending/rejected items and invalidates digest cache only on approval", async () => {
  const adapter = createInMemoryAdapter();
  const queue = createGroupQueueStore();
  const invalidated: string[] = [];

  const pendingItem = nominateGroupMemory(
    {
      inviteCode: "club-alpha",
      bookId: "on-liberty",
      distilledArgument: "Algorithmic amplification breaks Mill's slow-debate assumption.",
      counterQuestion: "When does distribution count as harm?",
    },
    queue
  );
  const rejectedItem = nominateGroupMemory(
    {
      inviteCode: "club-alpha",
      bookId: "on-liberty",
      distilledArgument: "Rejected claim that should never enter group recall.",
    },
    queue
  );

  assert.equal(listGroupMemoryQueue("club-alpha", "on-liberty", queue).length, 2);
  assert.deepEqual(
    await recallGroupMemory("club-alpha", "on-liberty", "algorithmic harm", adapter),
    []
  );

  await reviewGroupMemory(
    "club-alpha",
    "on-liberty",
    rejectedItem.id,
    "rejected",
    adapter,
    queue,
    (groupHash, bookId) => invalidated.push(`${groupHash}:${bookId}`)
  );
  assert.equal(invalidated.length, 0);
  assert.deepEqual(
    await recallGroupMemory("club-alpha", "on-liberty", "rejected claim", adapter),
    []
  );

  await reviewGroupMemory(
    "club-alpha",
    "on-liberty",
    pendingItem.id,
    "approved",
    adapter,
    queue,
    (groupHash, bookId) => invalidated.push(`${groupHash}:${bookId}`)
  );
  assert.equal(invalidated.length, 1);
  assert.equal(invalidated[0], `${deriveGroupHash("club-alpha")}:on-liberty`);

  const recalled = await recallGroupMemory(
    "club-alpha",
    "on-liberty",
    "algorithmic harm",
    adapter
  );
  assert.equal(recalled.length, 1);
  assert.ok(recalled[0].distilledArgument.includes("Algorithmic amplification"));

  // Duplicate review rejected with 409
  await assert.rejects(
    () =>
      reviewGroupMemory("club-alpha", "on-liberty", pendingItem.id, "rejected", adapter, queue),
    (error: unknown) => error instanceof GroupMemoryError && error.status === 409
  );
});

test("clearReaderMemory isolates deletion to one owner without touching other owners or groups", async () => {
  const adapter = createInMemoryAdapter();
  const queue = createGroupQueueStore();

  await retainDebateMemory(
    "owner-a",
    {
      bookId: "on-liberty",
      bookTitle: "On Liberty",
      thesis: "Harm principle",
      messages: [{ role: "user", content: "Owner A opposes strict censorship." }],
    },
    adapter
  );
  await retainDebateMemory(
    "owner-b",
    {
      bookId: "on-liberty",
      bookTitle: "On Liberty",
      thesis: "Harm principle",
      messages: [{ role: "user", content: "Owner B supports platform guardrails." }],
    },
    adapter
  );
  const item = nominateGroupMemory(
    {
      inviteCode: "shared-club",
      bookId: "on-liberty",
      distilledArgument: "Group questions informal social conformity.",
    },
    queue
  );
  await reviewGroupMemory("shared-club", "on-liberty", item.id, "approved", adapter, queue);

  await clearReaderMemory("owner-a", adapter);

  assert.deepEqual(await recallReaderMemory("owner-a", "on-liberty", "censorship", adapter), []);
  assert.equal(
    (await recallReaderMemory("owner-b", "on-liberty", "guardrails", adapter)).length,
    1
  );
  assert.equal(
    (await recallGroupMemory("shared-club", "on-liberty", "conformity", adapter)).length,
    1
  );
});

test("reflectReaderJourney returns honest empty state and synthesizes recurring themes once retained", async () => {
  const adapter = createInMemoryAdapter();

  const empty = await reflectReaderJourney("owner-empty", adapter);
  assert.equal(empty.memoryCount, 0);
  assert.match(empty.text, /No saved debate stances yet/i);

  await retainDebateMemory(
    "owner-empty",
    {
      bookId: "on-liberty",
      bookTitle: "On Liberty",
      thesis: "Harm principle",
      messages: [{ role: "user", content: "Individual autonomy should constrain authority." }],
    },
    adapter
  );
  await retainDebateMemory(
    "owner-empty",
    {
      bookId: "project-hail-mary",
      bookTitle: "Project Hail Mary",
      thesis: "Survival vs autonomy",
      messages: [{ role: "user", content: "Even in crisis, autonomy matters against authority." }],
    },
    adapter
  );

  const populated = await reflectReaderJourney("owner-empty", adapter);
  assert.equal(populated.memoryCount, 2);
  assert.match(populated.text, /On Liberty/);
  assert.match(populated.text, /autonomy/i);
});

test("createHindsightAdapter sends Bearer auth and hashed bankId without leaking raw inputs", async () => {
  const calls: { url: string; init: RequestInit }[] = [];
  const fakeFetch: typeof fetch = async (input, init) => {
    calls.push({ url: String(input), init: init ?? {} });
    const url = String(input);
    if (url.endsWith("/recall")) {
      return new Response(
        JSON.stringify({ results: [{ text: "Recalled stance on liberty." }] }),
        { status: 200, headers: { "Content-Type": "application/json" } }
      );
    }
    if (url.endsWith("/reflect")) {
      return new Response(JSON.stringify({ text: "You consistently favor autonomy." }), {
        status: 200,
        headers: { "Content-Type": "application/json" },
      });
    }
    return new Response("{}", { status: 200, headers: { "Content-Type": "application/json" } });
  };

  const adapter = createHindsightAdapter({
    baseUrl: "https://api.hindsight.example///",
    apiKey: "hs-secret-test",
    fetchImpl: fakeFetch,
  });

  const bankId = deriveBankId("raw-owner-cookie-value");
  await adapter.retain(bankId, "User argued liberty requires dissent.");
  const recalled = await adapter.recall(bankId, "liberty", 3);
  const reflected = await adapter.reflect(bankId, "evolution");
  await adapter.clear(bankId);

  assert.equal(calls.length, 4);
  assert.deepEqual(recalled, [{ text: "Recalled stance on liberty." }]);
  assert.equal(reflected, "You consistently favor autonomy.");
  for (const call of calls) {
    assert.ok(call.url.startsWith("https://api.hindsight.example/v1/default/banks/book-tale-"));
    assert.ok(!call.url.includes("raw-owner-cookie-value"));
    assert.equal((call.init.headers as Record<string, string>).Authorization, "Bearer hs-secret-test");
  }
});
