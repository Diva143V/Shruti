import assert from "node:assert/strict";
import type { AddressInfo } from "node:net";
import test from "node:test";
import { createApp } from "../app.js";
import { loadConfig } from "../config.js";
import { getMemoryAdapter } from "../memory.js";
import { createEphemeralMemoryStore } from "../memoryStore.js";
import { createMemoryWorkflow } from "../memoryWorkflow.js";
import {
  applyPronunciationGlossary,
  customGlossarySchema,
  MAX_CUSTOM_GLOSSARY_ENTRIES,
  MAX_GLOSSARY_REPLACEMENT_LENGTH,
  MAX_GLOSSARY_TERM_LENGTH,
} from "./glossary.js";

test("applyPronunciationGlossary rewrites IAST Sanskrit terms for en-IN without touching non-matching words", () => {
  const input =
    "In the Bhagavad Gītā, Kṛṣṇa explains Niṣkāma karma and Ātman to Arjuna across the Yoga Sūtras.";
  const output = applyPronunciationGlossary(input, { languageCode: "en-IN" });
  assert.ok(output.includes("Bhagavad Geeta"));
  assert.ok(output.includes("Krishna"));
  assert.ok(output.includes("Nishkaama"));
  assert.ok(output.includes("Aatman"));
  assert.ok(output.includes("Yoga Sootras"));
  // Displayed-style plain English words remain unchanged
  assert.ok(output.includes("explains"));
  assert.ok(output.includes("karma"));
  assert.ok(output.includes("Arjuna"));
});

test("applyPronunciationGlossary leaves native Indic scripts untouched for non-English locales", () => {
  const hindi = "भगवद्गीता में कृष्ण ने निष्काम कर्म का उपदेश दिया।";
  assert.equal(applyPronunciationGlossary(hindi, { languageCode: "hi-IN" }), hindi);

  const mixed = "Kṛṣṇa explains Ātman";
  assert.equal(applyPronunciationGlossary(mixed, { languageCode: "hi-IN" }), mixed);
});

test("applyPronunciationGlossary supports custom overrides, regex metacharacters, and single-pass non-cascading replacement", () => {
  const output = applyPronunciationGlossary("Bhagavad Gita vs C++ and alpha", {
    languageCode: "en-IN",
    customEntries: [
      { term: "Bhagavad Gita", replacement: "Bha-ga-vad Gee-taa" },
      { term: "C++", replacement: "C plus plus" },
      { term: "alpha", replacement: "beta" },
      { term: "beta", replacement: "gamma" },
    ],
  });
  assert.equal(output, "Bha-ga-vad Gee-taa vs C plus plus and beta");
});

test("applyPronunciationGlossary respects Unicode word boundaries and caseSensitive entries", () => {
  const out = applyPronunciationGlossary("Śruti and Shruti, plus myĀtmanX and WHO vs who", {
    languageCode: "en-IN",
    customEntries: [{ term: "WHO", replacement: "World Health Organization", caseSensitive: true }],
  });
  assert.ok(out.startsWith("Shruti and Shruti"));
  // Should not rewrite Ātman embedded inside another token
  assert.ok(out.includes("myĀtmanX"));
  assert.ok(out.includes("World Health Organization vs who"));
});

test("applyPronunciationGlossary handles NFD-decomposed Unicode and mixed caseSensitive/insensitive custom entries", () => {
  const nfdInput = "A\u0304tman and Bhagavad Gi\u0304ta\u0304";
  assert.equal(
    applyPronunciationGlossary(nfdInput, { languageCode: "en-IN" }),
    "Aatman and Bhagavad Geeta"
  );

  // Combining mark attached after term should prevent partial match
  const withCombiningSuffix = "S\u0301iva\u0304";
  assert.equal(
    applyPronunciationGlossary(withCombiningSuffix, { languageCode: "en-IN" }),
    withCombiningSuffix.normalize("NFC")
  );

  // Case-sensitive and case-insensitive entries for same lowercased letters must not collide
  const mixedCase = applyPronunciationGlossary("ASAP asap Asap", {
    languageCode: "en-IN",
    customEntries: [
      { term: "ASAP", replacement: "A S A P", caseSensitive: true },
      { term: "asap", replacement: "soon", caseSensitive: false },
    ],
  });
  assert.equal(mixedCase, "A S A P soon soon");
});

test("applyPronunciationGlossary handles empty input and ignores invalid custom entries", () => {
  assert.equal(applyPronunciationGlossary("", { languageCode: "en-IN" }), "");
  assert.equal(
    applyPronunciationGlossary("hello world", {
      languageCode: "en-IN",
      customEntries: [
        { term: "   ", replacement: "ignored" },
        { term: "hello", replacement: "   " },
        { term: "x".repeat(90), replacement: "too-long" },
      ],
    }),
    "hello world"
  );
});

test("customGlossarySchema enforces safe entry count and string length bounds", () => {
  const valid = customGlossarySchema.safeParse([
    { term: "Arjuna", replacement: "Ur-joo-na", caseSensitive: true },
  ]);
  assert.equal(valid.success, true);

  assert.equal(
    customGlossarySchema.safeParse(
      Array.from({ length: MAX_CUSTOM_GLOSSARY_ENTRIES + 1 }, (_, i) => ({
        term: `t${i}`,
        replacement: `r${i}`,
      }))
    ).success,
    false
  );
  assert.equal(
    customGlossarySchema.safeParse([
      { term: "a".repeat(MAX_GLOSSARY_TERM_LENGTH + 1), replacement: "ok" },
    ]).success,
    false
  );
  assert.equal(
    customGlossarySchema.safeParse([
      { term: "ok", replacement: "b".repeat(MAX_GLOSSARY_REPLACEMENT_LENGTH + 1) },
    ]).success,
    false
  );
  assert.equal(customGlossarySchema.safeParse([{ term: "   ", replacement: "ok" }]).success, false);
});

test("POST /api/voice/speak applies custom glossary without cache collision and rejects invalid bounds", async (t) => {
  const config = loadConfig({
    NODE_ENV: "test",
    SARVAM_MODE: "live",
    SARVAM_API_KEY: "test-sarvam-key",
    HINDSIGHT_MODE: "off",
  });
  const workflow = createMemoryWorkflow(createEphemeralMemoryStore(), getMemoryAdapter(config));
  const app = createApp(config, workflow);
  const server = app.listen(0, "127.0.0.1");
  await new Promise<void>((resolve) => server.once("listening", resolve));
  t.after(() => new Promise<void>((resolve) => server.close(() => resolve())));
  const { port } = server.address() as AddressInfo;
  const base = `http://127.0.0.1:${port}`;

  const sentTexts: string[] = [];
  const originalFetch = globalThis.fetch;
  globalThis.fetch = (async (input: string | URL | Request, init?: RequestInit) => {
    const url =
      typeof input === "string" ? input : input instanceof URL ? input.toString() : input.url;
    if (url.startsWith("https://api.sarvam.ai/text-to-speech")) {
      const body = JSON.parse(String(init?.body ?? "{}")) as { text?: string };
      sentTexts.push(body.text ?? "");
      return new Response(JSON.stringify({ audios: ["UklGRg=="] }), {
        status: 200,
        headers: { "Content-Type": "application/json" },
      });
    }
    return originalFetch(input, init);
  }) as typeof fetch;
  t.after(() => {
    globalThis.fetch = originalFetch;
  });

  const first = await fetch(`${base}/api/voice/speak`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      text: "Read Arjuna carefully.",
      glossary: [{ term: "Arjuna", replacement: "Ur-joo-na" }],
    }),
  });
  assert.equal(first.status, 200);
  const second = await fetch(`${base}/api/voice/speak`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      text: "Read Arjuna carefully.",
      glossary: [{ term: "Arjuna", replacement: "Aar-joo-naa" }],
    }),
  });
  assert.equal(second.status, 200);
  assert.deepEqual(sentTexts, ["Read Ur-joo-na carefully.", "Read Aar-joo-naa carefully."]);

  const invalid = await fetch(`${base}/api/voice/speak`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      text: "Hello",
      glossary: [{ term: "x".repeat(MAX_GLOSSARY_TERM_LENGTH + 1), replacement: "y" }],
    }),
  });
  assert.equal(invalid.status, 400);
});
