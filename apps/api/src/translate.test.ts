import assert from "node:assert/strict";
import { describe, it, beforeEach } from "node:test";
import type { AddressInfo } from "node:net";
import {
  MAX_PROMPT_EXCERPT_CHARS,
  MAX_TRANSLATE_CACHE,
  TranslateError,
  chunkTextForTranslate,
  clearTranslateCache,
  translateRequestSchema,
  translateText,
} from "./translate.js";
import { createApp } from "./app.js";
import { loadConfig } from "./config.js";
import { createNoopAdapter } from "./memory.js";
import { createMemoryWorkflow } from "./memoryWorkflow.js";
import { createEphemeralMemoryStore } from "./memoryStore.js";
import { setUploadStore } from "./uploads.js";
import { PGlite } from "@electric-sql/pglite";
import type pg from "pg";
import { createPostgresUploadStore, type UploadStore } from "./uploadStore.js";

describe("translateRequestSchema", () => {
  it("accepts mayura:v1 with code-mixed mode", () => {
    const parsed = translateRequestSchema.safeParse({
      text: "Liberty requires tolerating dissent.",
      targetLanguageCode: "hi-IN",
      model: "mayura:v1",
      mode: "code-mixed",
    });
    assert.equal(parsed.success, true);
  });

  it("rejects sarvam-translate:v1 with non-formal mode when no customPrompt is set", () => {
    const parsed = translateRequestSchema.safeParse({
      text: "Liberty requires tolerating dissent.",
      targetLanguageCode: "hi-IN",
      model: "sarvam-translate:v1",
      sourceLanguageCode: "en-IN",
      mode: "code-mixed",
    });
    assert.equal(parsed.success, false);
    assert.match(parsed.error.issues[0]?.message ?? "", /formal/i);
  });

  it("requires an explicit source language for formal Sarvam translation", async () => {
    const input = { text: "Hello", targetLanguageCode: "hi-IN", model: "sarvam-translate:v1" };
    assert.equal(translateRequestSchema.safeParse(input).success, false);
    assert.equal(translateRequestSchema.safeParse({ ...input, sourceLanguageCode: "auto" }).success, false);
    const parsed = translateRequestSchema.parse({ ...input, sourceLanguageCode: "en-IN" });
    const re = await translateText(parsed, {
      sarvamMode: "live", apiKey: "test-key",
      fetchImpl: async (_url, init) => {
        assert.equal(JSON.parse(String(init?.body)).source_language_code, "en-IN");
        return Response.json({ translated_text: "नमस्ते" });
      },
    });
    assert.equal(re.translatedText, "नमस्ते");
  });

  it("allows sarvam-translate:v1 with customPrompt regardless of mode", () => {
    const parsed = translateRequestSchema.safeParse({
      text: "Liberty requires tolerating dissent.",
      targetLanguageCode: "ta-IN",
      model: "sarvam-translate:v1",
      mode: "code-mixed",
      customPrompt: "Explain in warm Tanglish for a college student",
    });
    assert.equal(parsed.success, true);
  });

  it("rejects empty text and unsupported target languages", () => {
    assert.equal(
      translateRequestSchema.safeParse({ text: "   ", targetLanguageCode: "hi-IN" }).success,
      false
    );
    assert.equal(
      translateRequestSchema.safeParse({ text: "Hello", targetLanguageCode: "fr-FR" }).success,
      false
    );
  });
});

describe("chunkTextForTranslate", () => {
  it("returns single chunk when under limit", () => {
    const chunks = chunkTextForTranslate("Short passage.", 950);
    assert.deepEqual(chunks, ["Short passage."]);
  });

  it("splits long paragraphs below maxChars on boundaries including Sanskrit double danda", () => {
    const verse = "कर्मण्येवाधिकारस्ते मा फलेषु कदाचन ॥ ".repeat(20);
    const text = `${verse}\n\n${verse}`;
    const chunks = chunkTextForTranslate(text, 400);
    assert.ok(chunks.length >= 2);
    for (const chunk of chunks) {
      assert.ok(chunk.length <= 400, `chunk exceeded limit: ${chunk.length}`);
    }
  });

  it("hard-splits a single oversized token without spaces", () => {
    const longWord = "a".repeat(2100);
    const chunks = chunkTextForTranslate(longWord, 950);
    assert.equal(chunks.length, 3);
    assert.equal(chunks.join(""), longWord);
  });

  it("preserves words and Unicode characters and emits no empty input chunks", () => {
    assert.equal(chunkTextForTranslate("alpha ".repeat(160), 950).join(" "), "alpha ".repeat(160).trim());
    assert.deepEqual(chunkTextForTranslate("a" + " ".repeat(1900) + "b", 950), ["a b"]);
    assert.deepEqual(chunkTextForTranslate("a".repeat(949) + "😀b", 950), ["a".repeat(949), "😀b"]);
  });

  it("normalizes CRLF line endings", () => {
    const chunks = chunkTextForTranslate("Line one.\r\n\r\nLine two.", 950);
    assert.deepEqual(chunks, ["Line one.\n\nLine two."]);
  });
});

describe("translateText", () => {
  beforeEach(() => {
    clearTranslateCache();
  });

  it("returns deterministic demo output when sarvamMode is demo", async () => {
    const res = await translateText(
      { text: "Hello reader.", targetLanguageCode: "hi-IN", model: "mayura:v1", mode: "code-mixed" },
      { sarvamMode: "demo" }
    );
    assert.equal(res.strategy, "translate");
    assert.equal(res.model, "mayura:v1");
    assert.equal(res.mode, "code-mixed");
    assert.match(res.translatedText, /Demo translation → hi-IN · code-mixed/);
    assert.match(res.translatedText, /Hello reader\./);
  });

  it("calls Sarvam /translate with chunked requests when customPrompt is empty", async () => {
    const seenBodies: Array<Record<string, unknown>> = [];
    const fetchMock: typeof fetch = async (url, init) => {
      assert.equal(String(url), "https://api.sarvam.ai/translate");
      const body = JSON.parse(String(init?.body)) as Record<string, unknown>;
      seenBodies.push(body);
      return new Response(JSON.stringify({ translated_text: `TR:${String(body.input).slice(0, 12)}` }), {
        status: 200,
        headers: { "Content-Type": "application/json" },
      });
    };

    const longText = `${"First sentence about liberty and truth. ".repeat(30)}\n\n${"Second paragraph about harm. ".repeat(20)}`;
    const res = await translateText(
      { text: longText, targetLanguageCode: "hi-IN", model: "mayura:v1", mode: "code-mixed" },
      { sarvamMode: "live", apiKey: "test-key-1234", fetchImpl: fetchMock }
    );

    assert.ok(seenBodies.length >= 2);
    assert.equal(seenBodies[0]?.model, "mayura:v1");
    assert.equal(seenBodies[0]?.mode, "code-mixed");
    assert.equal(seenBodies[0]?.target_language_code, "hi-IN");
    assert.equal(res.strategy, "translate");
    assert.equal(res.model, "mayura:v1");
    assert.match(res.translatedText, /^TR:/);
  });

  it("isolates customPrompt as JSON in user message, flags truncation, and keeps system prompt static", async () => {
    let receivedSystem = "";
    let receivedUser = "";
    let promptCalls = 0;
    const longExcerpt = "A".repeat(MAX_PROMPT_EXCERPT_CHARS + 120);
    const promptReq = {
      text: longExcerpt,
      targetLanguageCode: "hi-IN" as const,
      model: "mayura:v1" as const,
      mode: "code-mixed" as const,
      customPrompt: "Explain in simple Hinglish for a college student",
    };
    const promptOpts = {
      sarvamMode: "live" as const,
      apiKey: "test-key-1234",
      useSharedCache: true,
      callModel: async (systemPrompt: string, messages: { role: string; content: string }[]) => {
        promptCalls += 1;
        receivedSystem = systemPrompt;
        receivedUser = messages[0]?.content ?? "";
        return "  Simple Hinglish version.\n";
      },
    };
    const res = await translateText(promptReq, promptOpts);
    const cachedRes = await translateText(promptReq, promptOpts);

    assert.equal(res.strategy, "prompt");
    assert.equal(res.model, "sarvam-105b-conversations");
    assert.equal(res.truncated, true);
    assert.equal(res.translatedText, "Simple Hinglish version.");
    assert.equal(cachedRes.cached, true);
    assert.equal(cachedRes.translatedText, "Simple Hinglish version.");
    assert.equal(promptCalls, 1);
    assert.doesNotMatch(receivedSystem, /simple Hinglish/i);
    assert.match(receivedSystem, /Hindi \(hi-IN\)/);
    const parsedUser = JSON.parse(receivedUser) as { styleInstruction: string; excerpt: string };
    assert.equal(parsedUser.styleInstruction, "Explain in simple Hinglish for a college student");
    assert.equal(parsedUser.excerpt.length, MAX_PROMPT_EXCERPT_CHARS);
  });

  it("caches when useSharedCache is true, bypasses when false, and evicts LRU entries", async () => {
    let calls = 0;
    const fetchMock: typeof fetch = async (_url, init) => {
      calls += 1;
      const body = JSON.parse(String(init?.body)) as { input: string };
      return new Response(JSON.stringify({ translated_text: `OUT:${body.input}` }), {
        status: 200,
        headers: { "Content-Type": "application/json" },
      });
    };

    const first = await translateText(
      { text: "Cache me", targetLanguageCode: "hi-IN", model: "mayura:v1", mode: "code-mixed" },
      { sarvamMode: "live", apiKey: "key-1", useSharedCache: true, fetchImpl: fetchMock }
    );
    const second = await translateText(
      { text: "Cache me", targetLanguageCode: "hi-IN", model: "mayura:v1", mode: "code-mixed" },
      { sarvamMode: "live", apiKey: "key-1", useSharedCache: true, fetchImpl: fetchMock }
    );
    assert.equal(first.cached, false);
    assert.equal(second.cached, true);
    assert.equal(calls, 1);

    const bypassed = await translateText(
      { text: "Cache me", targetLanguageCode: "hi-IN", model: "mayura:v1", mode: "code-mixed" },
      { sarvamMode: "live", apiKey: "private-key", useSharedCache: false, fetchImpl: fetchMock }
    );
    assert.equal(bypassed.cached, false);
    assert.equal(calls, 2);

    // Fill cache past MAX_TRANSLATE_CACHE so oldest entry ("Cache me") is evicted
    for (let i = 0; i < MAX_TRANSLATE_CACHE; i += 1) {
      await translateText(
        { text: `entry-${i}`, targetLanguageCode: "hi-IN", model: "mayura:v1", mode: "formal" },
        { sarvamMode: "live", apiKey: "key-1", useSharedCache: true, fetchImpl: fetchMock }
      );
    }
    const evicted = await translateText(
      { text: "Cache me", targetLanguageCode: "hi-IN", model: "mayura:v1", mode: "code-mixed" },
      { sarvamMode: "live", apiKey: "key-1", useSharedCache: true, fetchImpl: fetchMock }
    );
    assert.equal(evicted.cached, false);
  });

  it("shares prompt-mode cache across mayura:v1 and sarvam-translate:v1", async () => {
    let calls = 0;
    const callModel = async () => {
      calls += 1;
      return "Shared adapted output.";
    };
    const r1 = await translateText(
      {
        text: "Same text",
        targetLanguageCode: "hi-IN",
        model: "mayura:v1",
        mode: "code-mixed",
        customPrompt: "Make it crisp",
      },
      { sarvamMode: "live", apiKey: "key-1", useSharedCache: true, callModel }
    );
    const r2 = await translateText(
      {
        text: "Same text",
        targetLanguageCode: "hi-IN",
        model: "sarvam-translate:v1",
        mode: "code-mixed",
        customPrompt: "Make it crisp",
      },
      { sarvamMode: "live", apiKey: "key-1", useSharedCache: true, callModel }
    );
    assert.equal(r1.cached, false);
    assert.equal(r2.cached, true);
    assert.equal(calls, 1);
  });

  it("maps 401/403/429, empty response, missing key, and prompt errors cleanly", async () => {
    for (const status of [401, 403, 429] as const) {
      const fetchMock: typeof fetch = async () =>
        new Response(JSON.stringify({ error: "boom" }), { status });
      await assert.rejects(
        () =>
          translateText(
            { text: "Test", targetLanguageCode: "hi-IN", model: "mayura:v1", mode: "formal" },
            { sarvamMode: "live", apiKey: "bad-key", fetchImpl: fetchMock }
          ),
        (err: unknown) => err instanceof TranslateError && err.status === status
      );
    }

    await assert.rejects(
      () =>
        translateText(
          { text: "Test", targetLanguageCode: "hi-IN", model: "mayura:v1", mode: "formal" },
          {
            sarvamMode: "live",
            apiKey: "key-1",
            fetchImpl: async () => new Response(JSON.stringify({ translated_text: "  " }), { status: 200 }),
          }
        ),
      (err: unknown) => err instanceof TranslateError && err.status === 502
    );

    const prevKey = process.env.SARVAM_API_KEY;
    delete process.env.SARVAM_API_KEY;
    try {
      await assert.rejects(
        () =>
          translateText(
            { text: "Test", targetLanguageCode: "hi-IN", model: "mayura:v1", mode: "formal" },
            { sarvamMode: "live", apiKey: "" }
          ),
        (err: unknown) => err instanceof TranslateError && err.status === 422
      );
    } finally {
      if (prevKey !== undefined) process.env.SARVAM_API_KEY = prevKey;
    }

    await assert.rejects(
      () =>
        translateText(
          {
            text: "Test",
            targetLanguageCode: "hi-IN",
            customPrompt: "Adapt",
          },
          {
            sarvamMode: "live",
            apiKey: "bad-key",
            callModel: async () => {
              const e = new Error("Forbidden") as Error & { status?: number };
              e.status = 403;
              throw e;
            },
          }
        ),
      (err: unknown) => err instanceof TranslateError && err.status === 403
    );
  });

  it("aborts cleanly when caller AbortSignal is aborted", async () => {
    const controller = new AbortController();
    controller.abort();
    await assert.rejects(
      () =>
        translateText(
          { text: "Test", targetLanguageCode: "hi-IN", model: "mayura:v1", mode: "formal" },
          {
            sarvamMode: "live",
            apiKey: "key-1",
            signal: controller.signal,
            fetchImpl: async () => {
              throw new Error("should not be called");
            },
          }
        ),
      (err: unknown) => err instanceof Error && err.name === "AbortError"
    );
  });
});

describe("HTTP routes: /api/books/:id/pages and /api/translate", () => {
  it("isolates pages by owner, clamps page index, and validates /api/translate", async (t) => {
    const ownerA = "a".repeat(64);
    const ownerB = "b".repeat(64);
    const bookId = "11111111-1111-4111-8111-111111111111";

    const mockStore: UploadStore = {
      list: async () => [],
      get: async (owner, id) => {
        if (owner !== ownerA || id !== bookId) return undefined;
        return {
          book: {
            id: bookId,
            title: "Sample Upload",
            author: "Author",
            thesis: "Thesis",
            reference: "Ref",
            genre: "Uploaded",
            source: "upload",
            pageCount: 5,
          },
          pages: [
            { page: 1, text: "First readable page." },
            { page: 3, text: "PDF page three after blank page two." },
          ],
        };
      },
      getCover: async () => undefined,
      save: async () => {
        throw new Error("not used");
      },
      remove: async () => false,
    };

    setUploadStore(mockStore);
    t.after(() => setUploadStore(undefined));

    const workflow = createMemoryWorkflow(createEphemeralMemoryStore(), createNoopAdapter());
    const config = loadConfig({ HINDSIGHT_MODE: "off", SARVAM_MODE: "demo" });
    const server = createApp(config, workflow).listen(0, "127.0.0.1");
    await new Promise<void>((resolve) => server.once("listening", resolve));
    t.after(async () => {
      server.closeAllConnections();
      await new Promise<void>((resolve) => server.close(() => resolve()));
      await workflow.stop();
    });
    const base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;

    // Wrong owner gets 404
    const wrongOwner = await fetch(`${base}/api/books/${bookId}/pages?page=1`, {
      headers: { Cookie: `book_tale_owner=${ownerB}` },
    });
    assert.equal(wrongOwner.status, 404);

    // Owner gets clamped page preserving actual PDF page number (3)
    const clamped = await fetch(`${base}/api/books/${bookId}/pages?page=99&limit=1`, {
      headers: { Cookie: `book_tale_owner=${ownerA}` },
    });
    assert.equal(clamped.status, 200);
    const body = (await clamped.json()) as { page: number; pageCount: number; pages: Array<{ page: number; text: string }> };
    assert.equal(body.page, 2);
    assert.equal(body.pageCount, 2);
    assert.equal(body.pages[0]?.page, 3);

    // /api/translate validation error -> 400
    const badTranslate = await fetch(`${base}/api/translate`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Cookie: `book_tale_owner=${ownerA}` },
      body: JSON.stringify({
        text: "Hello",
        targetLanguageCode: "hi-IN",
        model: "sarvam-translate:v1",
        mode: "code-mixed",
      }),
    });
    assert.equal(badTranslate.status, 400);

    // /api/translate demo mode -> 200
    const okTranslate = await fetch(`${base}/api/translate`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Cookie: `book_tale_owner=${ownerA}` },
      body: JSON.stringify({
        text: "Hello world",
        targetLanguageCode: "hi-IN",
        model: "mayura:v1",
        mode: "code-mixed",
      }),
    });
    assert.equal(okTranslate.status, 200);
    const trBody = (await okTranslate.json()) as { strategy: string; translatedText: string };
    assert.equal(trBody.strategy, "translate");
    assert.match(trBody.translatedText, /Demo translation/);
  });
});


it("reads a bounded PostgreSQL page window for the owning reader", async () => {
  const db = new PGlite();
  try {
    const store = await createPostgresUploadStore(db as unknown as pg.Pool);
    const id = "76c8bea2-3d2c-4c6f-9065-2c13b4639501";
    const pages = Array.from({ length: 15 }, (_, index) => ({ page: index + 4, text: `Passage ${index + 1}` }));
    await store.save("reader-a", {
      book: { id, source: "upload", title: "A test PDF" } as Parameters<typeof store.save>[1]["book"],
      pages,
    }, null);
    assert.deepEqual(await store.getPages?.("reader-a", id, 2, 3), {
      bookId: id, pageCount: 15, page: 2, pages: pages.slice(1, 4),
    });
    assert.deepEqual((await store.getPages?.("reader-a", id, 900, 10))?.pages, pages.slice(-1));
    assert.equal(await store.getPages?.("reader-b", id, 2, 3), undefined);
  } finally {
    await db.close();
  }
});
