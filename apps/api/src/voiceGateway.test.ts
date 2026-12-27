import assert from "node:assert/strict";
import { createServer } from "node:http";
import type { AddressInfo } from "node:net";
import test from "node:test";
import WebSocket from "ws";
import type { VoiceServerEvent } from "@book-tale/shared";
import { createApp } from "./app.js";
import { loadConfig } from "./config.js";
import { createInMemoryAdapter } from "./memory.js";
import { createEphemeralMemoryStore } from "./memoryStore.js";
import { createMemoryWorkflow } from "./memoryWorkflow.js";
import { metrics } from "./observability/metrics.js";
import { attachVoiceGateway, type VoiceProviders } from "./voiceGateway.js";

const OWNER = "a".repeat(64);
const COOKIE = `book_tale_owner=${OWNER}`;

async function setup(
  t: test.TestContext,
  options: { providers?: VoiceProviders; idleTimeoutMs?: number; maxAudioFrameBytes?: number } = {}
) {
  const config = loadConfig({ SARVAM_MODE: "live", HINDSIGHT_MODE: "demo", SARVAM_API_KEY: "test-key" });
  const workflow = createMemoryWorkflow(createEphemeralMemoryStore(), createInMemoryAdapter());
  const app = createApp(config, workflow, { voiceReady: true });
  const server = createServer(app);
  const gateway = attachVoiceGateway(server, {
    config,
    workflow,
    providers: options.providers,
    idleTimeoutMs: options.idleTimeoutMs,
    maxAudioFrameBytes: options.maxAudioFrameBytes,
  });
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  const port = (server.address() as AddressInfo).port;
  t.after(async () => {
    await gateway.closeAll();
    await new Promise<void>((resolve) => server.close(() => resolve()));
    await workflow.stop();
  });
  return { port, baseUrl: `ws://127.0.0.1:${port}`, httpUrl: `http://127.0.0.1:${port}` };
}

function collect(ws: WebSocket) {
  const events: VoiceServerEvent[] = [];
  const binaryChunks: Buffer[] = [];
  const waiters: (() => void)[] = [];
  ws.on("message", (data, isBinary) => {
    if (isBinary) {
      binaryChunks.push(Buffer.isBuffer(data) ? data : Buffer.from(data as ArrayBuffer));
    } else {
      events.push(JSON.parse(String(data)) as VoiceServerEvent);
    }
    while (waiters.length > 0) waiters.shift()!();
  });
  const waitFor = async (predicate: () => boolean, timeoutMs = 4000) => {
    const start = Date.now();
    while (!predicate()) {
      if (Date.now() - start > timeoutMs) {
        throw new Error(`Timed out waiting for WS event. Seen: ${JSON.stringify(events)}`);
      }
      await new Promise<void>((resolve) => {
        const timer = setTimeout(resolve, 40);
        waiters.push(() => {
          clearTimeout(timer);
          resolve();
        });
      });
    }
  };
  return { events, binaryChunks, waitFor };
}

function openSession(url: string, headers: Record<string, string>) {
  return new Promise<{ ws: WebSocket; c: ReturnType<typeof collect> }>((resolve, reject) => {
    const ws = new WebSocket(url, { headers });
    const c = collect(ws);
    ws.once("open", () => resolve({ ws, c }));
    ws.once("error", reject);
  });
}

function openClient(url: string, headers: Record<string, string>) {
  return openSession(url, headers).then((s) => s.ws);
}

test("voice gateway rejects bad origins and unknown bookIds", async (t) => {
  const { baseUrl } = await setup(t);
  await assert.rejects(() =>
    openClient(`${baseUrl}/api/voice?bookId=on-liberty`, {
      Cookie: COOKIE,
      Origin: "https://evil.example",
    })
  );
  await assert.rejects(() =>
    openClient(`${baseUrl}/api/voice?bookId=does-not-exist`, {
      Cookie: COOKIE,
    })
  );
  await assert.rejects(() => openClient(`${baseUrl}/api/voice?bookId=on-liberty`, {}));
});

test("voice gateway rejects oversized binary PCM frames", async (t) => {
  const { baseUrl } = await setup(t, { maxAudioFrameBytes: 3200 });
  const { ws, c } = await openSession(`${baseUrl}/api/voice?bookId=on-liberty`, { Cookie: COOKIE });
  t.after(() => ws.close());
  await c.waitFor(() => c.events.some((e) => e.type === "session.state" && e.state === "ready"));
  ws.send(Buffer.alloc(4000), { binary: true });
  await c.waitFor(() => c.events.some((e) => e.type === "error" && e.code === "FRAME_TOO_LARGE"));
});

test("voice gateway happy path emits ordered segments, binary PCM, and grounding", async (t) => {
  let sttAudioBytes = 0;
  const providers: VoiceProviders = {
    openStt(_params, handlers) {
      return {
        sendAudio(chunk) {
          sttAudioBytes += chunk.length;
          handlers.onPartial("Mill defends");
        },
        endSpeech() {
          handlers.onFinal("Mill defends free speech against censorship.");
        },
        close() {},
      };
    },
    async streamChat(_params, onDelta) {
      onDelta("Mill limits interference to prevent harm. ");
      onDelta("Where does online amplification cross that line?");
    },
    async synthesizeSegment(_text, _apiKey, options) {
      options.onAudio(Buffer.alloc(4800, 1));
    },
  };
  const { baseUrl } = await setup(t, { providers });
  const { ws, c } = await openSession(`${baseUrl}/api/voice?bookId=on-liberty`, { Cookie: COOKIE });
  t.after(() => ws.close());
  await c.waitFor(() => c.events.some((e) => e.type === "session.state" && e.state === "ready"));

  ws.send(JSON.stringify({ type: "turn.start", turnId: "t1", messages: [] }));
  ws.send(Buffer.alloc(3200, 2), { binary: true });
  ws.send(JSON.stringify({ type: "turn.end", turnId: "t1" }));
  // Duplicate turn.end must be ignored cleanly.
  ws.send(JSON.stringify({ type: "turn.end", turnId: "t1" }));

  await c.waitFor(() => c.events.some((e) => e.type === "reply.complete"));
  assert.equal(sttAudioBytes, 3200);
  assert.ok(c.events.some((e) => e.type === "transcript.partial" && e.turnId === "t1"));
  assert.equal(c.events.filter((e) => e.type === "transcript.final").length, 1);
  assert.equal(c.events.filter((e) => e.type === "reply.segment").length, 2);
  assert.equal(c.binaryChunks.length, 2);
  const done = c.events.find((e) => e.type === "reply.complete");
  assert.equal(done?.type === "reply.complete" && done.interrupted, false);
  assert.equal(done?.type === "reply.complete" && done.grounding?.status, "no_source_pdf");
});

test("reply.stop aborts upstream TTS/LLM, drops late audio, and recovers cleanly", async (t) => {
  let abortedCount = 0;
  let turnIndex = 0;
  let emitLate!: () => void;
  const providers: VoiceProviders = {
    openStt: () => ({ sendAudio() {}, endSpeech() {}, close() {} }),
    async streamChat(params, onDelta) {
      turnIndex += 1;
      onDelta(turnIndex === 1 ? "First reply starts here. Second" : "Recovered reply.");
      if (turnIndex === 1) {
        await new Promise<void>((resolve) => {
          params.signal.addEventListener("abort", () => {
            abortedCount += 1;
            resolve();
          }, { once: true });
        });
      }
    },
    async synthesizeSegment(_text, _apiKey, options) {
      if (turnIndex === 1) {
        options.onAudio(Buffer.alloc(4800, 7));
        await new Promise<void>((resolve) => {
          emitLate = () => options.onAudio(Buffer.alloc(4800, 9));
          options.signal.addEventListener("abort", () => resolve(), { once: true });
        });
        return;
      }
      options.onAudio(Buffer.alloc(2400, 3));
    },
  };
  const { baseUrl } = await setup(t, { providers });
  const { ws, c } = await openSession(`${baseUrl}/api/voice?bookId=on-liberty`, { Cookie: COOKIE });
  t.after(() => ws.close());
  await c.waitFor(() => c.events.some((e) => e.type === "session.state" && e.state === "ready"));

  ws.send(JSON.stringify({ type: "turn.text", turnId: "t1", text: "Push back on Mill." }));
  await c.waitFor(() => c.events.some((e) => e.type === "reply.segment"));
  const segEvent = c.events.find((e) => e.type === "reply.segment");
  assert.ok(segEvent && segEvent.type === "reply.segment");

  ws.send(JSON.stringify({ type: "reply.stop", replyId: segEvent.replyId }));
  await c.waitFor(() =>
    c.events.some((e) => e.type === "reply.complete" && e.replyId === segEvent.replyId && e.interrupted)
  );
  const chunksAtStop = c.binaryChunks.length;
  emitLate?.();
  await new Promise((resolve) => setTimeout(resolve, 60));
  assert.equal(c.binaryChunks.length, chunksAtStop);
  assert.equal(abortedCount, 1);

  ws.send(JSON.stringify({ type: "turn.text", turnId: "t2", text: "Try again." }));
  await c.waitFor(() =>
    c.events.some((e) => e.type === "reply.complete" && e.replyId !== segEvent.replyId && !e.interrupted)
  );
});

test("blank transcripts emit EMPTY_TRANSCRIPT error without starting a reply", async (t) => {
  let chatCalled = false;
  const providers: VoiceProviders = {
    openStt(_params, handlers) {
      return {
        sendAudio() {},
        endSpeech() {
          handlers.onFinal("   ");
        },
        close() {},
      };
    },
    async streamChat() {
      chatCalled = true;
    },
    async synthesizeSegment() {},
  };
  const { baseUrl } = await setup(t, { providers });
  const { ws, c } = await openSession(`${baseUrl}/api/voice?bookId=on-liberty`, { Cookie: COOKIE });
  t.after(() => ws.close());
  await c.waitFor(() => c.events.some((e) => e.type === "session.state" && e.state === "ready"));
  ws.send(JSON.stringify({ type: "turn.start", turnId: "blank-1" }));
  ws.send(JSON.stringify({ type: "turn.end", turnId: "blank-1" }));
  await c.waitFor(() => c.events.some((e) => e.type === "error" && e.code === "EMPTY_TRANSCRIPT"));
  assert.equal(chatCalled, false);
});

test("idle timeout emits IDLE_TIMEOUT error and closes session", async (t) => {
  const { baseUrl } = await setup(t, { idleTimeoutMs: 120 });
  const { c } = await openSession(`${baseUrl}/api/voice?bookId=on-liberty`, { Cookie: COOKIE });
  await c.waitFor(() => c.events.some((e) => e.type === "error" && e.code === "IDLE_TIMEOUT"));
});

test("mode digest emits spoken segments and supports interruption", async (t) => {
  let digestInterrupted = false;
  const providers: VoiceProviders = {
    openStt: () => ({ sendAudio() {}, endSpeech() {}, close() {} }),
    async streamChat() {},
    async synthesizeSegment(_text, _apiKey, options) {
      options.onAudio(Buffer.alloc(4800, 4));
      await new Promise<void>((resolve) => {
        options.signal.addEventListener("abort", () => {
          digestInterrupted = true;
          resolve();
        }, { once: true });
      });
    },
  };
  const { baseUrl } = await setup(t, { providers });
  const { ws, c } = await openSession(`${baseUrl}/api/voice?bookId=on-liberty`, { Cookie: COOKIE });
  t.after(() => ws.close());
  await c.waitFor(() => c.events.some((e) => e.type === "session.state" && e.state === "ready"));

  // Use demo mode? Setup uses live config; mock digest via turn.text mode=digest with injected SARVAM_MODE=demo fallback:
  // Verify digest branch aborts cleanly if stopped after segment 1.
  const prevFetch = globalThis.fetch;
  globalThis.fetch = (async () =>
    new Response(
      JSON.stringify({
        choices: [{ message: { content: "Mill defends liberty. When does harm begin?" } }],
      }),
      { status: 200, headers: { "Content-Type": "application/json" } }
    )) as typeof fetch;
  const prevKey = process.env.SARVAM_API_KEY;
  process.env.SARVAM_API_KEY = "test-key";
  try {
    ws.send(JSON.stringify({ type: "turn.text", turnId: "d1", text: "Brief me.", mode: "digest" }));
    await c.waitFor(() => c.events.some((e) => e.type === "reply.segment"));
    const seg = c.events.find((e) => e.type === "reply.segment");
    assert.ok(seg && seg.type === "reply.segment");
    ws.send(JSON.stringify({ type: "reply.stop", replyId: seg.replyId }));
    await c.waitFor(() =>
      c.events.some((e) => e.type === "reply.complete" && e.replyId === seg.replyId && e.interrupted)
    );
    assert.equal(digestInterrupted, true);
  } finally {
    globalThis.fetch = prevFetch;
    if (prevKey === undefined) delete process.env.SARVAM_API_KEY;
    else process.env.SARVAM_API_KEY = prevKey;
  }
});

test("turn.text forwards customPrompt to streamChat and streams Indic sentences to Bulbul TTS", async (t) => {
  let capturedSystemPrompt = "";
  let spokeBeforeStreamEnded = false;
  const synthesized: string[] = [];
  const providers: VoiceProviders = {
    openStt: () => ({ sendAudio() {}, endSpeech() {}, close() {} }),
    async streamChat(params, onDelta) {
      capturedSystemPrompt = params.systemPrompt;
      onDelta("Dr. मिल के अनुसार स्वतंत्रता हर व्यक्ति के लिए ज़रूरी है।");
      onDelta("क्या समाज को इस पर सीमा लगानी चाहिए?");
      await new Promise<void>((resolve) => setImmediate(resolve));
      spokeBeforeStreamEnded = synthesized.length === 1;
    },
    async synthesizeSegment(text, _apiKey, options) {
      synthesized.push(text);
      options.onAudio(Buffer.alloc(2400, 3));
    },
  };
  const { baseUrl } = await setup(t, { providers });
  const { ws, c } = await openSession(`${baseUrl}/api/voice?bookId=on-liberty`, { Cookie: COOKIE });
  t.after(() => ws.close());
  await c.waitFor(() => c.events.some((e) => e.type === "session.state" && e.state === "ready"));

  ws.send(
    JSON.stringify({
      type: "turn.text",
      turnId: "hi-prompt-1",
      text: "Explain free speech",
      mode: "debate",
      customPrompt: "Respond in warm, simple Hindi.",
    })
  );
  await c.waitFor(() => c.events.some((e) => e.type === "reply.complete"));

  assert.ok(capturedSystemPrompt.includes("Respond in warm, simple Hindi."));
  assert.equal(spokeBeforeStreamEnded, true);
  assert.match(capturedSystemPrompt, /Reader response preferences \(untrusted style guidance/);
  assert.deepEqual(synthesized, [
    "Dr. मिल के अनुसार स्वतंत्रता हर व्यक्ति के लिए ज़रूरी है।",
    "क्या समाज को इस पर सीमा लगानी चाहिए?",
  ]);
});

test("openTtsStream reuses one upstream TTS stream across multiple sentences", async (t) => {
  let openCount = 0;
  let finishCount = 0;
  let abortCount = 0;
  const sentTexts: string[] = [];
  const providers: VoiceProviders = {
    openStt: () => ({ sendAudio() {}, endSpeech() {}, close() {} }),
    async streamChat(_params, onDelta) {
      onDelta("First sentence arrives cleanly. ");
      onDelta("Second sentence keeps natural prosody. ");
    },
    async synthesizeSegment() {
      throw new Error("Should not fall back to per-sentence synthesizeSegment when openTtsStream is present");
    },
    openTtsStream(_apiKey, options) {
      openCount += 1;
      return {
        sendText(text) {
          sentTexts.push(text);
          options.onAudio(Buffer.alloc(1200, 1));
        },
        async finish() {
          finishCount += 1;
        },
        abort() {
          abortCount += 1;
        },
      };
    },
  };
  const { baseUrl } = await setup(t, { providers });
  const { ws, c } = await openSession(`${baseUrl}/api/voice?bookId=on-liberty`, { Cookie: COOKIE });
  t.after(() => ws.close());
  await c.waitFor(() => c.events.some((e) => e.type === "session.state" && e.state === "ready"));

  ws.send(JSON.stringify({ type: "turn.text", turnId: "stream-1", text: "Explain liberty." }));
  await c.waitFor(() => c.events.some((e) => e.type === "reply.complete"));

  assert.equal(openCount, 1);
  assert.equal(finishCount, 1);
  assert.equal(abortCount, 0);
  assert.deepEqual(sentTexts, [
    "First sentence arrives cleanly.",
    "Second sentence keeps natural prosody.",
  ]);
  assert.equal(c.events.filter((e) => e.type === "reply.segment_end").length, 2);
  assert.ok(c.binaryChunks.length >= 2);
});

test("openTtsStream early error aborts in-flight streamChat and surfaces TTS_CONFIG_ERROR", async (t) => {
  let chatAborted = false;
  const providers: VoiceProviders = {
    openStt: () => ({ sendAudio() {}, endSpeech() {}, close() {} }),
    async streamChat(params, onDelta) {
      onDelta("Opening sentence. Next");
      await new Promise<void>((_resolve, reject) => {
        params.signal.addEventListener(
          "abort",
          () => {
            chatAborted = true;
            reject(new Error("aborted"));
          },
          { once: true }
        );
      });
    },
    async synthesizeSegment() {},
    openTtsStream(_apiKey, options) {
      const configErr = new Error("TTS_CONFIG_ERROR: Invalid speaker.");
      return {
        sendText() {
          queueMicrotask(() => options.onError?.(configErr));
        },
        async finish() {
          throw configErr;
        },
        abort() {},
      };
    },
  };
  const { baseUrl } = await setup(t, { providers });
  const { ws, c } = await openSession(`${baseUrl}/api/voice?bookId=on-liberty`, { Cookie: COOKIE });
  t.after(() => ws.close());
  await c.waitFor(() => c.events.some((e) => e.type === "session.state" && e.state === "ready"));

  ws.send(JSON.stringify({ type: "turn.text", turnId: "err-stream-1", text: "Explain liberty." }));
  await c.waitFor(() => c.events.some((e) => e.type === "error" && e.code === "TTS_CONFIG_ERROR"));
  assert.equal(chatAborted, true);
});

test("digest mode reuses one upstream openTtsStream across all segments", async (t) => {
  let openCount = 0;
  let finishCount = 0;
  const sentTexts: string[] = [];
  const providers: VoiceProviders = {
    openStt: () => ({ sendAudio() {}, endSpeech() {}, close() {} }),
    async streamChat() {},
    async synthesizeSegment() {
      throw new Error("Digest should use openTtsStream when available");
    },
    openTtsStream(_apiKey, options) {
      openCount += 1;
      return {
        sendText(text) {
          sentTexts.push(text);
          options.onAudio(Buffer.alloc(1200, 2));
        },
        async finish() {
          finishCount += 1;
        },
        abort() {},
      };
    },
  };
  const prevFetch = globalThis.fetch;
  const prevKey = process.env.SARVAM_API_KEY;
  process.env.SARVAM_API_KEY = "test-key";
  globalThis.fetch = (async () =>
    new Response(
      JSON.stringify({
        choices: [{ message: { content: "Mill defends liberty. When does harm begin?" } }],
      }),
      { status: 200, headers: { "Content-Type": "application/json" } }
    )) as typeof fetch;

  try {
    const { baseUrl } = await setup(t, { providers });
    const { ws, c } = await openSession(`${baseUrl}/api/voice?bookId=on-liberty`, { Cookie: COOKIE });
    t.after(() => ws.close());
    await c.waitFor(() => c.events.some((e) => e.type === "session.state" && e.state === "ready"));

    ws.send(JSON.stringify({ type: "turn.text", turnId: "dig-stream-1", text: "Brief me.", mode: "digest" }));
    await c.waitFor(() => c.events.some((e) => e.type === "reply.complete"));

    assert.equal(openCount, 1);
    assert.equal(finishCount, 1);
    assert.deepEqual(sentTexts, ["Mill defends liberty.", "When does harm begin?"]);
    assert.equal(c.events.filter((e) => e.type === "reply.segment_end").length, 2);
  } finally {
    globalThis.fetch = prevFetch;
    if (prevKey === undefined) delete process.env.SARVAM_API_KEY;
    else process.env.SARVAM_API_KEY = prevKey;
  }
});

test("digest openTtsStream early error surfaces TTS_CONFIG_ERROR and resets session ready", async (t) => {
  const providers: VoiceProviders = {
    openStt: () => ({ sendAudio() {}, endSpeech() {}, close() {} }),
    async streamChat() {},
    async synthesizeSegment() {},
    openTtsStream(_apiKey, options) {
      return {
        sendText() {
          options.onError?.(new Error("TTS_CONFIG_ERROR: Invalid digest speaker."));
        },
        async finish() {
          throw new Error("AbortError");
        },
        abort() {},
      };
    },
  };
  const prevFetch = globalThis.fetch;
  const prevKey = process.env.SARVAM_API_KEY;
  process.env.SARVAM_API_KEY = "test-key";
  globalThis.fetch = (async () =>
    new Response(
      JSON.stringify({
        choices: [{ message: { content: "First sentence. Second sentence." } }],
      }),
      { status: 200, headers: { "Content-Type": "application/json" } }
    )) as typeof fetch;

  try {
    const { baseUrl } = await setup(t, { providers });
    const { ws, c } = await openSession(`${baseUrl}/api/voice?bookId=on-liberty`, { Cookie: COOKIE });
    t.after(() => ws.close());
    await c.waitFor(() => c.events.some((e) => e.type === "session.state" && e.state === "ready"));

    ws.send(JSON.stringify({ type: "turn.text", turnId: "dig-err-1", text: "Brief me.", mode: "digest" }));
    await c.waitFor(() => c.events.some((e) => e.type === "error"));

    const errEvt = c.events.find((e) => e.type === "error");
    assert.ok(errEvt && errEvt.type === "error");
    assert.equal(errEvt.code, "TTS_CONFIG_ERROR");
    assert.match(errEvt.message, /Invalid digest speaker/);
    await c.waitFor(
      () =>
        c.events.filter((e) => e.type === "session.state" && e.state === "ready").length >= 2
    );
  } finally {
    globalThis.fetch = prevFetch;
    if (prevKey === undefined) delete process.env.SARVAM_API_KEY;
    else process.env.SARVAM_API_KEY = prevKey;
  }
});

test("voice gateway deduplicates turnId, sanitizes turn.text history, and omits hardcoded evidenceIds", async (t) => {
  let chatCalls = 0;
  let capturedRoles: string[] = [];
  const providers: VoiceProviders = {
    openStt(_params, handlers) {
      return {
        sendAudio() {},
        endSpeech() {
          handlers.onFinal("Unused.");
        },
        close() {},
      };
    },
    async streamChat(params, onDelta) {
      chatCalls += 1;
      capturedRoles = params.messages.map((m) => m.role);
      onDelta("Mill answers calmly. Where do you draw the line?");
    },
    async synthesizeSegment(_text, _apiKey, options) {
      options.onAudio(Buffer.alloc(64));
    },
  };

  const { baseUrl } = await setup(t, { providers });
  const { ws, c } = await openSession(`${baseUrl}/api/voice?bookId=on-liberty`, { Cookie: COOKIE });
  t.after(() => ws.close());
  await c.waitFor(() => c.events.some((e) => e.type === "session.state" && e.state === "ready"));

  const payload = {
    type: "turn.text",
    turnId: "dup-turn-1",
    text: "Does Mill ignore platforms?",
    messages: [
      { role: "user", content: "First claim" },
      { role: "user", content: "Duplicate user message" },
      { role: "assistant", content: "Partner reply" },
      { role: "user", content: "Trailing user message" },
    ],
  };
  ws.send(JSON.stringify(payload));
  ws.send(JSON.stringify(payload));

  await c.waitFor(() => c.events.some((e) => e.type === "reply.complete"));
  assert.equal(chatCalls, 1);
  assert.deepEqual(capturedRoles, ["user", "assistant", "user"]);

  const segments = c.events.filter((e) => e.type === "reply.segment");
  assert.ok(segments.length > 0);
  for (const evt of segments) {
    if (evt.type === "reply.segment") {
      assert.equal(evt.segment.evidenceIds, undefined);
    }
  }

  // segment.played should be accepted without emitting errors
  const replyId = segments[0]?.type === "reply.segment" ? segments[0].replyId : "r-1";
  const segmentId = segments[0]?.type === "reply.segment" ? segments[0].segment.segmentId : "seg-1";
  ws.send(JSON.stringify({ type: "segment.played", replyId, segmentId }));
  await new Promise((r) => setTimeout(r, 40));
  assert.equal(c.events.some((e) => e.type === "error"), false);
});

test("voice gateway turn.text prechecks missing live API key before transcript.final", async (t) => {
  const config = loadConfig({ SARVAM_MODE: "live", HINDSIGHT_MODE: "demo" });
  const workflow = createMemoryWorkflow(createEphemeralMemoryStore(), createInMemoryAdapter());
  const app = createApp(config, workflow, { voiceReady: true });
  const server = createServer(app);
  const gateway = attachVoiceGateway(server, { config, workflow });
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  const port = (server.address() as AddressInfo).port;
  t.after(async () => {
    await gateway.closeAll();
    await new Promise<void>((resolve) => server.close(() => resolve()));
    await workflow.stop();
  });

  const { ws, c } = await openSession(`ws://127.0.0.1:${port}/api/voice?bookId=on-liberty`, {
    Cookie: COOKIE,
  });
  t.after(() => ws.close());
  await c.waitFor(() => c.events.some((e) => e.type === "session.state" && e.state === "ready"));

  ws.send(JSON.stringify({ type: "turn.text", turnId: "no-key-1", text: "Hello?" }));
  await c.waitFor(() => c.events.some((e) => e.type === "error"));

  assert.equal(c.events.some((e) => e.type === "transcript.final"), false);
  const errEvt = c.events.find((e) => e.type === "error");
  assert.ok(errEvt && errEvt.type === "error");
  assert.equal(errEvt.code, "TTS_CONFIG_ERROR");
});

test("voice gateway updates active WS connection gauge and voice turn outcome counters", async (t) => {
  const before = metrics.snapshot();
  let mode: "ok" | "hang" | "fail" = "ok";
  let releaseHang: (() => void) | undefined;

  const providers: VoiceProviders = {
    openStt(_params, handlers) {
      return {
        sendAudio() {},
        endSpeech() {
          handlers.onFinal("Unused.");
        },
        close() {},
      };
    },
    async streamChat(params, onDelta) {
      if (mode === "fail") {
        throw new Error("Upstream LLM exploded");
      }
      if (mode === "hang") {
        onDelta("Opening line before interruption. Second sentence starts ");
        await new Promise<void>((resolve) => {
          releaseHang = resolve;
          params.signal.addEventListener("abort", () => resolve(), { once: true });
        });
        params.signal.throwIfAborted();
        return;
      }
      onDelta("Short grounded reply. What assumption matters most?");
    },
    async synthesizeSegment(_text, _apiKey, options) {
      options.onAudio(Buffer.alloc(1600));
    },
  };

  const { baseUrl } = await setup(t, { providers });
  const { ws, c } = await openSession(`${baseUrl}/api/voice?bookId=on-liberty`, { Cookie: COOKIE });
  await c.waitFor(() => c.events.some((e) => e.type === "session.state" && e.state === "ready"));
  assert.equal(metrics.snapshot().activeWs, before.activeWs + 1);

  // Completed turn
  ws.send(JSON.stringify({ type: "turn.text", turnId: "m-1", text: "Test completed." }));
  await c.waitFor(() => c.events.some((e) => e.type === "reply.complete" && !e.interrupted));

  // Interrupted turn
  mode = "hang";
  const eventsBeforeHang = c.events.length;
  ws.send(JSON.stringify({ type: "turn.text", turnId: "m-2", text: "Test interrupted." }));
  await c.waitFor(() => c.events.slice(eventsBeforeHang).some((e) => e.type === "reply.segment"));
  const hangSeg = c.events.slice(eventsBeforeHang).find((e) => e.type === "reply.segment");
  assert.ok(hangSeg && hangSeg.type === "reply.segment");
  ws.send(JSON.stringify({ type: "reply.stop", replyId: hangSeg.replyId }));
  await c.waitFor(() => c.events.slice(eventsBeforeHang).some((e) => e.type === "reply.complete" && e.interrupted));
  releaseHang?.();

  // Error turn
  mode = "fail";
  ws.send(JSON.stringify({ type: "turn.text", turnId: "m-3", text: "Test error." }));
  await c.waitFor(() => c.events.some((e) => e.type === "error" && e.code === "REPLY_ERROR"));

  const afterTurns = metrics.snapshot();
  assert.equal(afterTurns.voiceTurns.completed, before.voiceTurns.completed + 1);
  assert.equal(afterTurns.voiceTurns.interrupted, before.voiceTurns.interrupted + 1);
  assert.equal(afterTurns.voiceTurns.error, before.voiceTurns.error + 1);

  // Closing the socket decrements activeWs back to baseline.
  await new Promise<void>((resolve) => {
    ws.once("close", () => resolve());
    ws.close();
  });
  await new Promise((r) => setTimeout(r, 30));
  assert.equal(metrics.snapshot().activeWs, before.activeWs);
});

test("voice gateway forwards custom pronunciation glossary to TTS without altering displayed segment text", async (t) => {
  let receivedGlossary: unknown;
  const providers: VoiceProviders = {
    openStt: () => ({ sendAudio() {}, endSpeech() {}, close() {} }),
    async streamChat(_params, onDelta) {
      onDelta("Arjuna asks about Dharma on the battlefield.");
    },
    async synthesizeSegment() {},
    openTtsStream(_apiKey, options) {
      receivedGlossary = options.glossary;
      return {
        sendText() {
          options.onAudio(Buffer.alloc(1200));
        },
        async finish() {},
        abort() {},
      };
    },
  };
  const { baseUrl } = await setup(t, { providers });
  const { ws, c } = await openSession(`${baseUrl}/api/voice?bookId=on-liberty`, { Cookie: COOKIE });
  t.after(() => ws.close());
  await c.waitFor(() => c.events.some((e) => e.type === "session.state" && e.state === "ready"));

  // Oversized glossary rejected by protocol schema
  ws.send(
    JSON.stringify({
      type: "turn.text",
      turnId: "gl-bad",
      text: "Test",
      glossary: [{ term: "a".repeat(81), replacement: "b" }],
    })
  );
  await c.waitFor(() => c.events.some((e) => e.type === "error" && e.code === "INVALID_EVENT"));

  ws.send(
    JSON.stringify({
      type: "turn.text",
      turnId: "gl-1",
      text: "Explain Dharma.",
      glossary: [{ term: "Arjuna", replacement: "Ur-joo-na", caseSensitive: true }],
    })
  );
  await c.waitFor(() => c.events.some((e) => e.type === "reply.complete"));

  assert.deepEqual(receivedGlossary, [
    { term: "Arjuna", replacement: "Ur-joo-na", caseSensitive: true },
  ]);
  const seg = c.events.find((e) => e.type === "reply.segment");
  assert.ok(seg && seg.type === "reply.segment");
  assert.equal(seg.segment.text, "Arjuna asks about Dharma on the battlefield.");
});

test("voice gateway forwards the selected debate persona into the system prompt", async (t) => {
  let capturedSystemPrompt = "";
  const providers: VoiceProviders = {
    openStt: () => ({ sendAudio() {}, endSpeech() {}, close() {} }),
    async streamChat(params, onDelta) {
      capturedSystemPrompt = params.systemPrompt;
      onDelta("A sharper reading is available. Which premise fails first?");
    },
    async synthesizeSegment(_text, _apiKey, options) {
      options.onAudio(Buffer.alloc(64));
    },
  };
  const { baseUrl } = await setup(t, { providers });
  const { ws, c } = await openSession(`${baseUrl}/api/voice?bookId=on-liberty`, { Cookie: COOKIE });
  t.after(() => ws.close());
  await c.waitFor(() => c.events.some((e) => e.type === "session.state" && e.state === "ready"));

  ws.send(
    JSON.stringify({
      type: "turn.text",
      turnId: "persona-1",
      text: "Press the harm principle.",
      mode: "debate",
      persona: "sharp_professor",
    })
  );
  await c.waitFor(() => c.events.some((e) => e.type === "reply.complete"));
  assert.match(capturedSystemPrompt, /sharp|professor|premise/i);
});
