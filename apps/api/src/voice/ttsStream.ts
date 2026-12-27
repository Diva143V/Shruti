import type { VoiceSettings } from "@book-tale/shared";
import { applyProEmotionTags } from "../emotionTags.js";
import { resolveVoiceSettings } from "../voiceCatalog.js";
import { applyPronunciationGlossary } from "./glossary.js";
import {
  openSarvamWebSocket,
  type TtsStreamSession,
  type TtsSynthesizeOptions,
  wsDataToString,
} from "./protocol.js";
import { chunkTextForPro } from "./sentenceSplitter.js";

export function stripWavHeaderIfPresent(audio: Buffer): Buffer {
  // Defensively strip a RIFF...WAVE header so Web Audio never plays header bytes as a click.
  if (
    audio.length > 44 &&
    audio.toString("ascii", 0, 4) === "RIFF" &&
    audio.toString("ascii", 8, 12) === "WAVE"
  ) {
    let offset = 12;
    while (offset + 8 <= audio.length) {
      const chunkId = audio.toString("ascii", offset, offset + 4);
      const chunkSize = audio.readUInt32LE(offset + 4);
      offset += 8;
      if (chunkId === "data") {
        return audio.subarray(offset);
      }
      offset += chunkSize + (chunkSize % 2);
    }
    return audio.subarray(44);
  }
  return audio;
}

function classifyBulbulError(parsed: Record<string, unknown>): Error {
  const data =
    parsed.data && typeof parsed.data === "object" && !Array.isArray(parsed.data)
      ? (parsed.data as Record<string, unknown>)
      : undefined;
  const rawMsg =
    typeof data?.message === "string"
      ? data.message
      : typeof parsed.message === "string"
        ? parsed.message
        : "";
  const isLikelyConfig = /speaker|voice|language|model|invalid|unsupported|access|permission/i.test(
    rawMsg
  );
  if (isLikelyConfig) {
    const safeMsg = rawMsg.replace(/\s+/g, " ").trim().slice(0, 140);
    return new Error(
      `TTS_CONFIG_ERROR: ${safeMsg || "Voice settings were rejected by Bulbul TTS."}`
    );
  }
  return new Error("Bulbul TTS returned an error");
}

export async function synthesizeV4ProRest(
  text: string,
  apiKey: string,
  voice: VoiceSettings,
  options: TtsSynthesizeOptions
): Promise<void> {
  // Expand scholarly pronunciation hints before chunking so expansions never
  // push a chunk past Sarvam Bulbul v4 Pro's 500-char REST request limit.
  const pronounced = applyPronunciationGlossary(text, {
    languageCode: voice.languageCode,
    customEntries: options.glossary,
  });
  const chunks = chunkTextForPro(pronounced, 480);
  const aggregateDeadline = AbortSignal.timeout(120_000);
  for (const chunk of chunks) {
    options.signal.throwIfAborted();
    aggregateDeadline.throwIfAborted();
    const timeoutSignal = AbortSignal.timeout(90_000);
    const signal = AbortSignal.any([timeoutSignal, aggregateDeadline, options.signal]);
    const response = await fetch("https://api.sarvam.ai/text-to-speech", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "api-subscription-key": apiKey,
      },
      signal,
      body: JSON.stringify({
        text: applyProEmotionTags(chunk, "bulbul:v4-pro"),
        language_code: voice.languageCode,
        model: "bulbul:v4-pro",
        speaker: voice.speaker,
        pace: voice.pace,
        pitch: voice.pitch,
        loudness: voice.loudness,
        enable_preprocessing: true,
        output_audio_codec: "linear16",
        speech_sample_rate: 24000,
      }),
    });
    if (!response.ok) {
      if (response.status === 401 || response.status === 403) {
        throw new Error(
          "TTS_CONFIG_ERROR: Sarvam rejected this API key for Bulbul v4 Pro. Check your key in Voice settings."
        );
      }
      if (response.status === 422) {
        throw new Error(
          "TTS_CONFIG_ERROR: Bulbul v4 Pro is not enabled on this Sarvam account yet (422). Switch to Bulbul v4 Flash or request Pro access."
        );
      }
      if (response.status === 400) {
        throw new Error(
          "TTS_CONFIG_ERROR: Bulbul v4 Pro rejected this voice, language, or text (400). Try another v4 speaker."
        );
      }
      throw new Error(`Bulbul v4 Pro REST failed (${response.status})`);
    }
    const data = (await response.json()) as { audios?: unknown[] };
    const b64 = data.audios?.[0];
    if (typeof b64 !== "string" || !b64.trim()) {
      throw new Error("Bulbul v4 Pro returned empty audio.");
    }
    if (!options.signal.aborted) {
      options.onAudio(stripWavHeaderIfPresent(Buffer.from(b64, "base64")));
    }
  }
}

export function openSarvamTtsStream(
  apiKey: string,
  options: TtsSynthesizeOptions
): TtsStreamSession {
  const voice = resolveVoiceSettings(options.voice);
  const endpoint = `wss://api.sarvam.ai/text-to-speech/ws?model=${encodeURIComponent(voice.ttsModel)}&send_completion_event=true`;
  const ws = openSarvamWebSocket(endpoint, apiKey);
  let isOpen = false;
  let finished = false;
  let settled = false;
  let sentAnyText = false;
  const queuedTexts: string[] = [];
  let resolveDone: (() => void) | undefined;
  let rejectDone: ((err: Error) => void) | undefined;
  const donePromise = new Promise<void>((resolve, reject) => {
    resolveDone = resolve;
    rejectDone = reject;
  });
  donePromise.catch(() => undefined);

  let timer: ReturnType<typeof setTimeout> | undefined;
  const settle = (err?: Error) => {
    if (settled) return;
    settled = true;
    if (timer) clearTimeout(timer);
    options.signal.removeEventListener("abort", onAbort);
    try {
      ws.close();
    } catch {
      // ignore
    }
    if (err) {
      rejectDone?.(err);
      if (!options.signal.aborted) {
        options.onError?.(err);
      }
    } else {
      resolveDone?.();
    }
  };

  const onAbort = () => {
    const err = new Error("Aborted");
    err.name = "AbortError";
    settle(err);
  };

  const writeText = (text: string) => {
    const pronounced = applyPronunciationGlossary(text, {
      languageCode: voice.languageCode,
      customEntries: options.glossary,
    });
    const payload = sentAnyText ? ` ${pronounced}` : pronounced;
    ws.send(JSON.stringify({ type: "text", data: { text: payload } }));
    sentAnyText = true;
  };

  const sendFlushIfReady = () => {
    if (!isOpen || !finished || settled) return;
    if (!sentAnyText) {
      settle();
      return;
    }
    try {
      ws.send(JSON.stringify({ type: "flush" }));
    } catch {
      settle(new Error("Bulbul TTS WebSocket send failed"));
    }
  };

  if (options.signal.aborted) {
    onAbort();
  } else {
    options.signal.addEventListener("abort", onAbort, { once: true });
    // 90 s accommodates up to 75 s spoken briefings as well as debate turns.
    timer = setTimeout(() => settle(new Error("TTS synthesis timed out")), 90_000);
  }

  ws.addEventListener("open", () => {
    if (settled) return;
    isOpen = true;
    try {
      ws.send(
        JSON.stringify({
          type: "config",
          data: {
            language_code: voice.languageCode,
            speaker: voice.speaker,
            pace: voice.pace,
            pitch: voice.pitch,
            loudness: voice.loudness,
            temperature: voice.temperature,
            enable_preprocessing: true,
            min_buffer_size: 50,
            output_audio_codec: "linear16",
            speech_sample_rate: 24000,
          },
        })
      );
      while (queuedTexts.length > 0 && !settled) {
        const next = queuedTexts.shift()!;
        writeText(next);
      }
      sendFlushIfReady();
    } catch {
      settle(new Error("Bulbul TTS WebSocket send failed"));
    }
  });

  ws.addEventListener("message", (event) => {
    if (settled) return;
    let parsed: Record<string, unknown>;
    try {
      parsed = JSON.parse(wsDataToString(event.data)) as Record<string, unknown>;
    } catch {
      return;
    }
    const type = parsed.type;
    const data =
      parsed.data && typeof parsed.data === "object" && !Array.isArray(parsed.data)
        ? (parsed.data as Record<string, unknown>)
        : undefined;

    if (type === "error") {
      settle(classifyBulbulError(parsed));
      return;
    }
    if (type === "audio" && typeof data?.audio === "string") {
      if (!options.signal.aborted) {
        options.onAudio(stripWavHeaderIfPresent(Buffer.from(data.audio, "base64")));
      }
    }
    if (type === "event" && data?.event_type === "final") {
      settle();
    }
  });

  ws.addEventListener("error", () => {
    settle(new Error("Bulbul TTS WebSocket error"));
  });

  ws.addEventListener("close", () => {
    if (!settled) {
      if (!options.signal.aborted) {
        settle(new Error("Bulbul TTS WebSocket closed before synthesis completed."));
      } else {
        settle();
      }
    }
  });

  return {
    sendText(text: string) {
      const clean = text.trim();
      if (!clean || settled || finished) return;
      if (!isOpen) {
        queuedTexts.push(clean);
        return;
      }
      try {
        writeText(clean);
      } catch {
        settle(new Error("Bulbul TTS WebSocket send failed"));
      }
    },
    finish() {
      if (finished) return donePromise;
      finished = true;
      sendFlushIfReady();
      return donePromise;
    },
    abort() {
      onAbort();
    },
  };
}

export function synthesizeSarvamSegment(
  text: string,
  apiKey: string,
  options: TtsSynthesizeOptions
): Promise<void> {
  const cleaned = text.trim();
  if (!cleaned || options.signal.aborted) return Promise.resolve();
  const voice = resolveVoiceSettings(options.voice);
  if (voice.ttsModel === "bulbul:v4-pro") {
    return synthesizeV4ProRest(cleaned, apiKey, voice, options);
  }
  const endpoint = `wss://api.sarvam.ai/text-to-speech/ws?model=${encodeURIComponent(voice.ttsModel)}&send_completion_event=true`;

  return new Promise<void>((resolve, reject) => {
    const ws = openSarvamWebSocket(endpoint, apiKey);
    let settled = false;

    const finish = (err?: Error) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      options.signal.removeEventListener("abort", onAbort);
      try {
        ws.close();
      } catch {
        // ignore
      }
      if (err) reject(err);
      else resolve();
    };

    const onAbort = () => {
      const err = new Error("Aborted");
      err.name = "AbortError";
      finish(err);
    };

    const timer = setTimeout(() => {
      finish(new Error("TTS synthesis timed out"));
    }, 25_000);

    if (options.signal.aborted) {
      onAbort();
      return;
    }
    options.signal.addEventListener("abort", onAbort, { once: true });

    ws.addEventListener("open", () => {
      if (settled) return;
      ws.send(
        JSON.stringify({
          type: "config",
          data: {
            language_code: voice.languageCode,
            speaker: voice.speaker,
            pace: voice.pace,
            pitch: voice.pitch,
            loudness: voice.loudness,
            temperature: voice.temperature,
            enable_preprocessing: true,
            output_audio_codec: "linear16",
            speech_sample_rate: 24000,
          },
        })
      );
      ws.send(
        JSON.stringify({
          type: "text",
          data: {
            text: applyPronunciationGlossary(cleaned, {
              languageCode: voice.languageCode,
              customEntries: options.glossary,
            }),
          },
        })
      );
      ws.send(JSON.stringify({ type: "flush" }));
    });

    ws.addEventListener("message", (event) => {
      if (settled) return;
      let parsed: Record<string, unknown>;
      try {
        parsed = JSON.parse(wsDataToString(event.data)) as Record<string, unknown>;
      } catch {
        return;
      }
      const type = parsed.type;
      const data =
        parsed.data && typeof parsed.data === "object" && !Array.isArray(parsed.data)
          ? (parsed.data as Record<string, unknown>)
          : undefined;

      if (type === "error") {
        finish(classifyBulbulError(parsed));
        return;
      }
      if (type === "audio" && typeof data?.audio === "string") {
        if (!options.signal.aborted) {
          options.onAudio(stripWavHeaderIfPresent(Buffer.from(data.audio, "base64")));
        }
      }
      if (type === "event" && data?.event_type === "final") {
        finish();
      }
    });

    ws.addEventListener("error", () => {
      finish(new Error("Bulbul TTS WebSocket error"));
    });

    ws.addEventListener("close", () => {
      if (!settled) {
        if (!options.signal.aborted) {
          finish(new Error("Bulbul TTS WebSocket closed before synthesis completed."));
        } else {
          finish();
        }
      }
    });
  });
}
