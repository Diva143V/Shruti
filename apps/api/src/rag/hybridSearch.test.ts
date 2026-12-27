import assert from "node:assert/strict";
import type { AddressInfo } from "node:net";
import test from "node:test";
import { createApp } from "../app.js";
import { loadConfig } from "../config.js";
import { getMemoryAdapter } from "../memory.js";
import { createEphemeralMemoryStore } from "../memoryStore.js";
import { createMemoryWorkflow } from "../memoryWorkflow.js";
import { cosineSimilarity, createLocalHashEmbeddingProvider } from "./embeddings.js";
import {
  createHybridRetriever,
  reciprocalRankFusion,
  type SearchDocument,
} from "./hybridSearch.js";

test("local hash embedding provider is deterministic and L2-normalized", async () => {
  const provider = createLocalHashEmbeddingProvider(64);
  const [a, b, c] = await provider.embed([
    "duty and dharma in conflict",
    "duty and dharma in conflict",
    "orbital mechanics spacecraft fuel",
  ]);
  assert.equal(a.length, 64);
  assert.ok(Math.abs(cosineSimilarity(a, b) - 1) < 1e-6);
  assert.ok(cosineSimilarity(a, c) < 0.5);
});

test("reciprocalRankFusion rewards documents ranked well by multiple retrievers", () => {
  const fused = reciprocalRankFusion(
    [
      [
        { id: "doc-a", score: 10 },
        { id: "doc-b", score: 8 },
      ],
      [
        { id: "doc-b", score: 0.9 },
        { id: "doc-c", score: 0.8 },
      ],
    ],
    60
  );
  // doc-b appears in both lists so its RRF score beats doc-a and doc-c.
  assert.ok((fused.get("doc-b")?.score ?? 0) > (fused.get("doc-a")?.score ?? 0));
  assert.ok((fused.get("doc-b")?.score ?? 0) > (fused.get("doc-c")?.score ?? 0));
});

test("createHybridRetriever ranks relevant passages and GET /api/search serves results", async (t) => {
  const docs: SearchDocument[] = [
    {
      id: "1",
      kind: "book",
      bookId: "gita",
      title: "Bhagavad Gita",
      snippet: "Duty without attachment",
      text: "Krishna counsels Arjuna on selfless action, dharma, and equanimity on the battlefield.",
    },
    {
      id: "2",
      kind: "book",
      bookId: "atomic",
      title: "Atomic Habits",
      snippet: "Small routines compound",
      text: "Daily behavioral cues, friction reduction, and habit loops shape long-term outcomes.",
    },
  ];
  const retriever = createHybridRetriever();
  const hits = await retriever.search("dharma selfless action", docs, { limit: 5 });
  assert.ok(hits.length >= 1);
  assert.equal(hits[0].bookId, "gita");
  assert.equal(hits[0].matchedBy, "hybrid");

  const config = loadConfig({ NODE_ENV: "test", SARVAM_MODE: "demo", HINDSIGHT_MODE: "off" });
  const workflow = createMemoryWorkflow(createEphemeralMemoryStore(), getMemoryAdapter(config));
  const app = createApp(config, workflow);
  const server = app.listen(0, "127.0.0.1");
  await new Promise<void>((resolve) => server.once("listening", resolve));
  t.after(() => new Promise<void>((resolve) => server.close(() => resolve())));
  const { port } = server.address() as AddressInfo;

  const res = await fetch(`http://127.0.0.1:${port}/api/search?q=dharma&limit=5`);
  assert.equal(res.status, 200);
  const data = (await res.json()) as { hits: Array<{ bookId: string }>; indexedCount: number };
  assert.ok(data.indexedCount >= 33);
  assert.ok(data.hits.length >= 1);
});

test("createHybridRetriever reuses precomputedEmbeddings without re-embedding cached documents", async () => {
  const baseProvider = createLocalHashEmbeddingProvider(32);
  let embedCalls = 0;
  let embeddedTexts = 0;
  const countingProvider = {
    id: "counting-hash-32",
    dimensions: 32,
    async embed(texts: readonly string[]) {
      embedCalls += 1;
      embeddedTexts += texts.length;
      return baseProvider.embed(texts);
    },
  };
  const docs: SearchDocument[] = [
    {
      id: "d1",
      kind: "book",
      bookId: "gita",
      title: "Gita",
      snippet: "Duty",
      text: "Selfless duty dharma",
    },
    {
      id: "d2",
      kind: "book",
      bookId: "med",
      title: "Meditations",
      snippet: "Stoic",
      text: "Control your judgments",
    },
  ];
  const retriever = createHybridRetriever(countingProvider);
  const cached = await retriever.embedDocuments(docs);
  embedCalls = 0;
  embeddedTexts = 0;

  const hits = await retriever.search("dharma", docs, { precomputedEmbeddings: cached });
  assert.equal(embedCalls, 1);
  assert.equal(embeddedTexts, 1); // Only query text embedded.
  assert.equal(hits[0]?.bookId, "gita");
});
