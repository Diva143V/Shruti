import { readFile } from "node:fs/promises";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

/**
 * Day 1 smoke test for Saaras v4 Realtime STT WebSocket.
 * Reads SARVAM_API_KEY from environment (run with: npx tsx --env-file-if-exists=.env apps/api/scripts/smoke-saaras.ts).
 * Defaults to downsampling data/smoke/bulbul-24k.pcm (24 kHz -> 16 kHz mono linear16 PCM),
 * or accepts --input <path-to-16k-mono-pcm-or-wav>.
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

function messageDataToString(data: unknown): string {
  if (typeof data === "string") return data;
  if (data instanceof ArrayBuffer) return Buffer.from(data).toString("utf8");
  if (ArrayBuffer.isView(data)) {
    return Buffer.from(data.buffer, data.byteOffset, data.byteLength).toString("utf8");
  }
  return String(data);
}

function stripWavHeaderIfPresent(buf: Buffer): { pcm: Buffer; sampleRate: number } {
  if (
    buf.length >= 44 &&
    buf.toString("ascii", 0, 4) === "RIFF" &&
    buf.toString("ascii", 8, 12) === "WAVE"
  ) {
    const sampleRate = buf.readUInt32LE(24);
    let offset = 12;
    while (offset + 8 <= buf.length) {
      const chunkId = buf.toString("ascii", offset, offset + 4);
      const chunkSize = buf.readUInt32LE(offset + 4);
      if (chunkId === "data") {
        return {
          pcm: buf.subarray(offset + 8, Math.min(buf.length, offset + 8 + chunkSize)),
          sampleRate,
        };
      }
      offset += 8 + chunkSize + (chunkSize % 2);
    }
  }
  return { pcm: buf, sampleRate: 16000 };
}

function resampleLinear16Mono(pcm: Buffer, fromRate: number, toRate: number): Buffer {
  if (fromRate <= 0 || toRate <= 0) {
    throw new Error(`Invalid sample rate (${fromRate} -> ${toRate}).`);
  }
  if (fromRate === toRate) return pcm;
  const inSamples = Math.floor(pcm.length / 2);
  if (inSamples === 0) return Buffer.alloc(0);
  const outSamples = Math.max(1, Math.floor((inSamples * toRate) / fromRate));
  const out = Buffer.alloc(outSamples * 2);
  const ratio = fromRate / toRate;

  for (let i = 0; i < outSamples; i += 1) {
    const pos = i * ratio;
    const idx = Math.floor(pos);
    const frac = pos - idx;
    const s0 = pcm.readInt16LE(Math.min(idx, inSamples - 1) * 2);
    const s1 = pcm.readInt16LE(Math.min(idx + 1, inSamples - 1) * 2);
    const sample = Math.max(-32768, Math.min(32767, Math.round(s0 + (s1 - s0) * frac)));
    out.writeInt16LE(sample, i * 2);
  }
  return out;
}

function sleep(ms: number): Promise<void> {
  return new Promise((r) => setTimeout(r, ms));
}

function getArgValue(flag: string): string | undefined {
  const index = process.argv.indexOf(flag);
  return index >= 0 ? process.argv[index + 1] : undefined;
}

async function main(): Promise<void> {
  const apiKey = process.env.SARVAM_API_KEY;
  if (!apiKey) {
    throw new Error("SARVAM_API_KEY is missing. Set it in root .env before running smoke-saaras.ts.");
  }

  const repoRoot = resolve(dirname(fileURLToPath(import.meta.url)), "../../..");
  const inputArg = getArgValue("--input");
  let pcm16k: Buffer;
  let sourceLabel: string;

  if (inputArg) {
    const raw = await readFile(resolve(inputArg));
    const parsed = stripWavHeaderIfPresent(raw);
    pcm16k = resampleLinear16Mono(parsed.pcm, parsed.sampleRate, 16000);
    sourceLabel = `${inputArg} (${parsed.sampleRate}Hz -> 16000Hz)`;
  } else {
    const bulbulPath = resolve(repoRoot, "data/smoke/bulbul-24k.pcm");
    const raw24k = await readFile(bulbulPath);
    pcm16k = resampleLinear16Mono(raw24k, 24000, 16000);
    sourceLabel = "data/smoke/bulbul-24k.pcm (24000Hz -> 16000Hz)";
  }

  // Cap test clip to 12 seconds to keep smoke test fast and credits minimal
  const maxBytes = 12 * 16000 * 2;
  if (pcm16k.length > maxBytes) {
    pcm16k = pcm16k.subarray(0, maxBytes);
  }

  const keyterms = ["John Stuart Mill", "On Liberty", "Frankenstein"];
  const params = new URLSearchParams({
    model: "saaras:v4",
    language_code: "en-IN",
    mode: "transcribe",
    encoding: "linear16",
    sample_rate: "16000",
    endpointing: "manual",
    stream_type: "fast",
    keyterms: JSON.stringify(keyterms),
  });
  const endpoint = `wss://api.sarvam.ai/speech-to-text-realtime/ws?${params.toString()}`;

  const startedAt = performance.now();
  const events: { event: string; tMs: number; payload: unknown }[] = [];
  let partials = 0;
  let finals: string[] = [];
  let speechEndAt: number | null = null;
  let finalReceivedAt: number | null = null;
  let openMs = 0;

  await new Promise<void>((resolvePromise, reject) => {
    const ws = openSarvamWebSocket(endpoint, apiKey);
    let settled = false;
    let postFinalTimer: ReturnType<typeof setTimeout> | undefined;

    const timer = setTimeout(() => {
      if (!settled) {
        done(new Error("Saaras v4 WebSocket timed out after 30s without transcript.final."));
      }
    }, 30_000);

    const done = (err?: Error) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      if (postFinalTimer) clearTimeout(postFinalTimer);
      try {
        ws.close();
      } catch {
        // ignore
      }
      if (err) reject(err);
      else resolvePromise();
    };

    ws.addEventListener("open", async () => {
      openMs = Math.round(performance.now() - startedAt);
      try {
        ws.send(JSON.stringify({ event: "speech_start" }));
        const chunkBytes = 3200; // 100 ms of 16 kHz mono linear16 PCM
        for (let offset = 0; offset < pcm16k.length; offset += chunkBytes) {
          if (settled || ws.readyState !== WebSocket.OPEN) break;
          const slice = pcm16k.subarray(offset, offset + chunkBytes);
          ws.send(slice);
          await sleep(100);
        }
        speechEndAt = performance.now();
        if (!settled && ws.readyState === WebSocket.OPEN) {
          ws.send(JSON.stringify({ event: "speech_end" }));
        }
      } catch (err) {
        done(err instanceof Error ? err : new Error(String(err)));
      }
    });

    ws.addEventListener("message", (event) => {
      if (settled) return;
      const text = messageDataToString(event.data);
      const tMs = Math.round(performance.now() - startedAt);
      let parsed: Record<string, unknown>;
      try {
        parsed = JSON.parse(text) as Record<string, unknown>;
      } catch {
        events.push({ event: "non_json", tMs, payload: text.slice(0, 200) });
        return;
      }

      const evName = String(parsed.event ?? parsed.type ?? "unknown");
      events.push({ event: evName, tMs, payload: parsed });

      if (evName === "transcript.partial") {
        partials += 1;
      } else if (evName === "transcript.final") {
        finalReceivedAt = performance.now();
        const transcript =
          typeof parsed.transcript === "string"
            ? parsed.transcript
            : typeof parsed.text === "string"
              ? parsed.text
              : JSON.stringify(parsed);
        finals.push(transcript);
        if (!postFinalTimer) {
          postFinalTimer = setTimeout(() => done(), 300);
        }
      } else if (evName === "error") {
        done(new Error(`Saaras v4 error event: ${JSON.stringify(parsed)}`));
      }
    });

    ws.addEventListener("error", () => {
      done(new Error("Saaras v4 WebSocket error (check API key, query params, and network)."));
    });

    ws.addEventListener("close", (event) => {
      if (!settled) {
        if (finals.length > 0) {
          done();
        } else {
          done(
            new Error(
              `Saaras v4 WebSocket closed before transcript.final (code=${event.code}, reason=${event.reason || "none"}, events=${events.length}).`
            )
          );
        }
      }
    });
  });

  console.log(
    JSON.stringify(
      {
        check: "saaras_v4_realtime_ws",
        source: sourceLabel,
        audioDurationSec: Number((pcm16k.length / 2 / 16000).toFixed(2)),
        keyterms,
        openMs,
        partialCount: partials,
        finalCount: finals.length,
        finals,
        speechEndToFinalMs:
          speechEndAt !== null && finalReceivedAt !== null
            ? Math.round(finalReceivedAt - speechEndAt)
            : null,
        eventCount: events.length,
        sampleEvents: [
          ...events.slice(0, 4),
          ...events.filter((e) => e.event === "transcript.final"),
        ],
      },
      null,
      2
    )
  );
}

main().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : error);
  process.exitCode = 1;
});
