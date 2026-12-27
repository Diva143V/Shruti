import type { Message } from "@book-tale/shared";
import {
  openSarvamWebSocket,
  wsDataToString,
  type SttHandlers,
  type SttSession,
} from "./protocol.js";

export function openSarvamStt(
  params: { languageCode: string; keyterms: string[]; apiKey: string },
  handlers: SttHandlers
): SttSession {
  const qs = new URLSearchParams({
    model: "saaras:v4",
    language_code: params.languageCode || "en-IN",
    mode: "transcribe",
    encoding: "linear16",
    sample_rate: "16000",
    endpointing: "manual",
    stream_type: "fast",
    keyterms: JSON.stringify(params.keyterms.slice(0, 25)),
  });
  const ws = openSarvamWebSocket(
    `wss://api.sarvam.ai/speech-to-text-realtime/ws?${qs.toString()}`,
    params.apiKey
  );
  let opened = false;
  let closed = false;
  let speechEnded = false;
  let sawFinal = false;
  const pendingAudio: Buffer[] = [];

  const safeClose = () => {
    if (closed) return;
    closed = true;
    pendingAudio.length = 0;
    try {
      ws.close();
    } catch {
      // ignore
    }
  };

  ws.addEventListener("open", () => {
    if (closed) return;
    opened = true;
    ws.send(JSON.stringify({ event: "speech_start" }));
    while (pendingAudio.length > 0 && ws.readyState === WebSocket.OPEN) {
      const chunk = pendingAudio.shift();
      if (chunk) ws.send(chunk);
    }
    if (speechEnded && ws.readyState === WebSocket.OPEN) {
      ws.send(JSON.stringify({ event: "speech_end" }));
    }
  });

  ws.addEventListener("message", (event) => {
    if (closed) return;
    let parsed: Record<string, unknown>;
    try {
      parsed = JSON.parse(wsDataToString(event.data)) as Record<string, unknown>;
    } catch {
      return;
    }
    const ev = String(parsed.event ?? parsed.type ?? "");
    if (ev === "transcript.partial") {
      const text = typeof parsed.text === "string" ? parsed.text : "";
      if (text) handlers.onPartial(text);
    } else if (ev === "transcript.final") {
      sawFinal = true;
      const text =
        typeof parsed.transcript === "string"
          ? parsed.transcript
          : typeof parsed.text === "string"
            ? parsed.text
            : "";
      handlers.onFinal(text);
      safeClose();
    } else if (ev === "error") {
      handlers.onError("STT_ERROR", "Speech recognition encountered an error.");
      safeClose();
    }
  });

  ws.addEventListener("error", () => {
    if (!closed && !sawFinal) {
      handlers.onError("STT_ERROR", "Unable to reach speech recognition.");
      safeClose();
    }
  });

  ws.addEventListener("close", () => {
    if (!closed && !sawFinal) {
      closed = true;
      handlers.onError("STT_CLOSED", "Speech connection closed before finishing.");
    }
  });

  return {
    sendAudio(pcm16k) {
      if (closed || speechEnded) return;
      if (!opened) {
        if (pendingAudio.length < 200) pendingAudio.push(pcm16k);
        return;
      }
      if (ws.readyState === WebSocket.OPEN) {
        ws.send(pcm16k);
      }
    },
    endSpeech() {
      if (closed || speechEnded) return;
      speechEnded = true;
      if (opened && ws.readyState === WebSocket.OPEN) {
        ws.send(JSON.stringify({ event: "speech_end" }));
      }
    },
    close: safeClose,
  };
}

export async function streamSarvamChat(
  params: {
    systemPrompt: string;
    messages: Message[];
    signal: AbortSignal;
    apiKey: string;
  },
  onDelta: (delta: string) => void
): Promise<void> {
  const timeoutSignal = AbortSignal.timeout(30_000);
  const signal = AbortSignal.any([timeoutSignal, params.signal]);
  const response = await fetch("https://api.sarvam.ai/v2/chat/completions", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "api-subscription-key": params.apiKey,
    },
    signal,
    body: JSON.stringify({
      model: "sarvam-105b-conversations",
      max_tokens: 300,
      temperature: 0.6,
      stream: true,
      stream_options: { include_usage: true },
      messages: [{ role: "system", content: params.systemPrompt }, ...params.messages],
    }),
  });
  if (!response.ok || !response.body) {
    throw new Error(`Sarvam SSE failed (${response.status})`);
  }

  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  let buffer = "";

  const processLine = (rawLine: string) => {
    const line = rawLine.trim();
    if (!line.startsWith("data:")) return;
    const payload = line.slice(5).trim();
    if (!payload || payload === "[DONE]") return;
    let parsed: { choices?: { delta?: { content?: string } }[] };
    try {
      parsed = JSON.parse(payload) as { choices?: { delta?: { content?: string } }[] };
    } catch {
      return;
    }
    if (!parsed.choices || parsed.choices.length === 0) return;
    const delta = parsed.choices[0]?.delta?.content;
    if (delta) onDelta(delta);
  };

  try {
    while (true) {
      signal.throwIfAborted();
      const { value, done } = await reader.read();
      if (done) {
        buffer += decoder.decode();
        if (buffer.trim()) processLine(buffer);
        break;
      }
      buffer += decoder.decode(value, { stream: true });
      const lines = buffer.split(/\r?\n/);
      buffer = lines.pop() ?? "";
      for (const rawLine of lines) {
        processLine(rawLine);
      }
    }
  } finally {
    try {
      await reader.cancel();
    } catch {
      // ignore
    }
  }
}
