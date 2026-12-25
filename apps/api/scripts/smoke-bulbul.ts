import { mkdir, writeFile } from "node:fs/promises";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

/**
 * Day 1 smoke test for Bulbul v4 Flash streaming TTS (WebSocket + optional HTTP stream).
 * Reads SARVAM_API_KEY from environment (run with: npx tsx --env-file-if-exists=.env apps/api/scripts/smoke-bulbul.ts).
 * Writes scratch PCM audio strictly inside data/smoke/ (gitignored).
 */

type HeaderWebSocketConstructor = new (
  url: string,
  options?: { headers?: Record<string, string> }
) => WebSocket;

function openSarvamWebSocket(url: string, apiKey: string): WebSocket {
  const WS = globalThis.WebSocket as unknown as HeaderWebSocketConstructor;
  return new WS(url, {
    headers: { "api-subscription-key": apiKey },
  });
}

function summarizeFrame(raw: unknown): Record<string, unknown> {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) {
    return { valueType: typeof raw };
  }
  const obj = raw as Record<string, unknown>;
  const summary: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(obj)) {
    if (key === "data" && value && typeof value === "object" && !Array.isArray(value)) {
      const inner: Record<string, unknown> = {};
      for (const [dk, dv] of Object.entries(value as Record<string, unknown>)) {
        inner[dk] =
          dk === "audio" && typeof dv === "string"
            ? `<base64 len=${dv.length}>`
            : dv;
      }
      summary[key] = inner;
    } else if (key === "audio" && typeof value === "string") {
      summary[key] = `<base64 len=${value.length}>`;
    } else {
      summary[key] = value;
    }
  }
  return summary;
}

function messageDataToString(data: unknown): string {
  if (typeof data === "string") return data;
  if (data instanceof ArrayBuffer) return Buffer.from(data).toString("utf8");
  if (ArrayBuffer.isView(data)) {
    return Buffer.from(data.buffer, data.byteOffset, data.byteLength).toString("utf8");
  }
  return String(data);
}

interface SynthesisResult {
  openMs: number;
  ttfaMs: number | null;
  totalMs: number;
  chunkCount: number;
  audioBytes: number;
  sawFinal: boolean;
  frameShapes: Record<string, unknown>[];
  pcm: Buffer;
}

async function runBulbulSynthesis(
  apiKey: string,
  sentences: string[],
  options: { closeOnFirstChunk?: boolean } = {}
): Promise<SynthesisResult> {
  const endpoint =
    "wss://api.sarvam.ai/text-to-speech/ws?model=bulbul:v4-flash&send_completion_event=true";
  const start = performance.now();

  return new Promise<SynthesisResult>((resolvePromise, reject) => {
    const ws = openSarvamWebSocket(endpoint, apiKey);
    const chunks: Buffer[] = [];
    const frameShapes: Record<string, unknown>[] = [];
    let openMs = 0;
    let ttfaMs: number | null = null;
    let sawFinal = false;
    let settled = false;

    const timer = setTimeout(() => {
      if (!settled) {
        settled = true;
        try {
          ws.close();
        } catch {
          // ignore
        }
        reject(new Error("Bulbul v4 Flash WebSocket timed out after 30s."));
      }
    }, 30_000);

    const finish = () => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      const pcm = Buffer.concat(chunks);
      resolvePromise({
        openMs: Math.round(openMs),
        ttfaMs: ttfaMs === null ? null : Math.round(ttfaMs),
        totalMs: Math.round(performance.now() - start),
        chunkCount: chunks.length,
        audioBytes: pcm.length,
        sawFinal,
        frameShapes,
        pcm,
      });
    };

    ws.addEventListener("open", () => {
      openMs = performance.now() - start;
      ws.send(
        JSON.stringify({
          type: "config",
          data: {
            language_code: "en-IN",
            speaker: "sanchita_en_companion",
            output_audio_codec: "linear16",
            speech_sample_rate: 24000,
          },
        })
      );
      for (const text of sentences) {
        ws.send(JSON.stringify({ type: "text", data: { text } }));
      }
      ws.send(JSON.stringify({ type: "flush" }));
    });

    ws.addEventListener("message", (event) => {
      if (settled) return;
      const text = messageDataToString(event.data);
      let parsed: Record<string, unknown>;
      try {
        parsed = JSON.parse(text) as Record<string, unknown>;
      } catch {
        if (frameShapes.length < 5) {
          frameShapes.push({ rawNonJsonLength: text.length });
        }
        return;
      }

      if (frameShapes.length < 5 || parsed.type === "event") {
        frameShapes.push(summarizeFrame(parsed));
      }

      const type = parsed.type;
      const data =
        parsed.data && typeof parsed.data === "object" && !Array.isArray(parsed.data)
          ? (parsed.data as Record<string, unknown>)
          : undefined;

      if (type === "error") {
        settled = true;
        clearTimeout(timer);
        try { ws.close(); } catch { /* ignore */ }
        reject(new Error(`Bulbul error frame: ${JSON.stringify(summarizeFrame(parsed))}`));
        return;
      }

      if (type === "audio" && typeof data?.audio === "string") {
        if (ttfaMs === null) {
          ttfaMs = performance.now() - start;
        }
        chunks.push(Buffer.from(data.audio, "base64"));
        if (options.closeOnFirstChunk) {
          try { ws.close(); } catch { /* ignore */ }
          finish();
          return;
        }
      }

      if (type === "event" && data?.event_type === "final") {
        sawFinal = true;
        try { ws.close(); } catch { /* ignore */ }
        finish();
      }
    });

    ws.addEventListener("error", () => {
      if (!settled) {
        settled = true;
        clearTimeout(timer);
        reject(new Error("Bulbul v4 Flash WebSocket error (check API key, model access, and network)."));
      }
    });

    ws.addEventListener("close", (event) => {
      if (!settled) {
        settled = true;
        clearTimeout(timer);
        reject(
          new Error(
            `Bulbul WebSocket closed early (code=${event.code}, reason=${event.reason || "none"}, chunks=${chunks.length}, sawFinal=${sawFinal}).`
          )
        );
      }
    });
  });
}

async function runHttpCompare(apiKey: string, text: string): Promise<void> {
  const start = performance.now();
  const response = await fetch("https://api.sarvam.ai/text-to-speech/stream", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "api-subscription-key": apiKey,
    },
    signal: AbortSignal.timeout(30_000),
    body: JSON.stringify({
      text,
      target_language_code: "en-IN",
      speaker: "sanchita_en_companion",
      model: "bulbul:v4-flash",
      output_audio_codec: "mp3",
    }),
  });
  const ttfbMs = Math.round(performance.now() - start);
  const contentType = response.headers.get("content-type");
  if (!response.ok) {
    const errText = await response.text();
    console.log(
      JSON.stringify(
        {
          check: "bulbul_http_stream",
          ok: false,
          status: response.status,
          ttfbMs,
          errorPreview: errText.slice(0, 300),
        },
        null,
        2
      )
    );
    return;
  }
  const bytes = Buffer.from(await response.arrayBuffer());
  console.log(
    JSON.stringify(
      {
        check: "bulbul_http_stream",
        ok: true,
        status: response.status,
        contentType,
        ttfbMs,
        totalMs: Math.round(performance.now() - start),
        audioBytes: bytes.length,
      },
      null,
      2
    )
  );
}

async function main(): Promise<void> {
  const apiKey = process.env.SARVAM_API_KEY;
  if (!apiKey) {
    throw new Error("SARVAM_API_KEY is missing. Set it in root .env before running smoke-bulbul.ts.");
  }

  const httpCompare = process.argv.includes("--http-compare");
  const repoRoot = resolve(dirname(fileURLToPath(import.meta.url)), "../../..");
  const outPath = resolve(repoRoot, "data/smoke/bulbul-24k.pcm");

  const sentences = [
    "John Stuart Mill argues in On Liberty that society may limit individual freedom only to prevent harm to others.",
    "Which modern rule tests that boundary most sharply in your view?",
  ];

  console.log("=== 1. Bulbul v4 Flash WS (full synthesis) ===");
  const full = await runBulbulSynthesis(apiKey, sentences);
  if (!full.sawFinal || full.audioBytes === 0) {
    throw new Error(
      `Bulbul full synthesis incomplete (sawFinal=${full.sawFinal}, audioBytes=${full.audioBytes}).`
    );
  }
  await mkdir(dirname(outPath), { recursive: true });
  await writeFile(outPath, full.pcm);

  console.log(
    JSON.stringify(
      {
        check: "bulbul_ws_full",
        model: "bulbul:v4-flash",
        speaker: "sanchita_en_companion",
        codec: "linear16",
        sampleRate: 24000,
        openMs: full.openMs,
        ttfaMs: full.ttfaMs,
        totalMs: full.totalMs,
        chunkCount: full.chunkCount,
        audioBytes: full.audioBytes,
        estimatedDurationSec: Number((full.audioBytes / 2 / 24000).toFixed(2)),
        sawFinal: full.sawFinal,
        savedPcm: outPath,
        sampleFrameShapes: full.frameShapes,
      },
      null,
      2
    )
  );

  console.log("\n=== 2. Bulbul v4 Flash WS (barge-in close + fresh socket) ===");
  const interrupted = await runBulbulSynthesis(
    apiKey,
    ["This sentence should be interrupted immediately after the very first audio chunk arrives."],
    { closeOnFirstChunk: true }
  );
  const recovery = await runBulbulSynthesis(apiKey, [
    "Mary Shelley's Frankenstein examines what ambition owes to creation.",
  ]);
  const recoveryOk = recovery.sawFinal && recovery.audioBytes > 0;
  console.log(
    JSON.stringify(
      {
        check: "bulbul_ws_barge_in",
        interruptedChunkCount: interrupted.chunkCount,
        interruptedAudioBytes: interrupted.audioBytes,
        interruptedTtfaMs: interrupted.ttfaMs,
        recoveryOk,
        recoveryTtfaMs: recovery.ttfaMs,
        recoveryTotalMs: recovery.totalMs,
        recoveryAudioBytes: recovery.audioBytes,
      },
      null,
      2
    )
  );
  if (!recoveryOk) {
    throw new Error(
      `Bulbul barge-in recovery failed (sawFinal=${recovery.sawFinal}, audioBytes=${recovery.audioBytes}).`
    );
  }

  if (httpCompare) {
    console.log("\n=== 3. Bulbul v4 Flash HTTP /text-to-speech/stream ===");
    await runHttpCompare(apiKey, "Liberty requires tolerance for dissent.");
  }
}

main().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : error);
  process.exitCode = 1;
});
