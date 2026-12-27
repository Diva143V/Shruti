import type { IncomingMessage } from "node:http";
import type { Duplex } from "node:stream";
import {
  type CustomGlossaryEntry,
  type Message,
  RESPONSE_PROMPT_MAX_LENGTH,
  type VoiceSettings,
} from "@book-tale/shared";
import type { RawData } from "ws";
import { z } from "zod";
import type { AuthService } from "../auth.js";
import type { AppConfig } from "../config.js";
import type { createMemoryWorkflow } from "../memoryWorkflow.js";
import { voiceSettingsSchema } from "../voiceCatalog.js";
import { customGlossarySchema } from "./glossary.js";

export const MAX_AUDIO_FRAME_BYTES = 16_000; // 500 ms of 16 kHz mono linear16 PCM
export const MAX_UTTERANCE_MS = 45_000;
export const DEFAULT_IDLE_TIMEOUT_MS = 5 * 60_000;
export const MAX_TURNS_PER_MINUTE = 12;
const COOKIE_RE = /^book_tale_owner=([a-f0-9]{64})$/;

const messageSchema = z.object({
  role: z.enum(["user", "assistant"]),
  content: z.string().trim().min(1).max(4000),
});

const interruptedSegmentSchema = z.object({
  segmentId: z.string().trim().min(1).max(64),
  text: z.string().trim().min(1).max(500),
  evidenceIds: z.array(z.string().trim().min(1).max(64)).max(10).optional(),
});

export const clientEventSchema = z.discriminatedUnion("type", [
  z.object({
    type: z.literal("turn.start"),
    turnId: z.string().trim().min(1).max(64),
    language: z.string().trim().min(2).max(16).optional(),
    mode: z.enum(["debate", "narration", "digest"]).optional(),
    groupCode: z.string().trim().min(4).max(128).optional(),
    useMemory: z.boolean().optional(),
    messages: z.array(messageSchema).max(24).optional(),
    interruptedSegment: interruptedSegmentSchema.optional(),
    voice: voiceSettingsSchema.optional(),
    glossary: customGlossarySchema.optional(),
    customPrompt: z.string().trim().max(RESPONSE_PROMPT_MAX_LENGTH).optional(),
    persona: z
      .enum([
        "balanced",
        "gentle_tutor",
        "sharp_professor",
        "devils_advocate",
        "cross_examiner",
        "historical_author",
        "code_switched_friend",
      ])
      .optional(),
  }),
  z.object({
    type: z.literal("turn.end"),
    turnId: z.string().trim().min(1).max(64),
  }),
  z.object({
    type: z.literal("turn.text"),
    turnId: z.string().trim().min(1).max(64),
    text: z.string().trim().min(1).max(4000),
    mode: z.enum(["debate", "narration", "digest"]).optional(),
    groupCode: z.string().trim().min(4).max(128).optional(),
    useMemory: z.boolean().optional(),
    messages: z.array(messageSchema).max(24).optional(),
    interruptedSegment: interruptedSegmentSchema.optional(),
    voice: voiceSettingsSchema.optional(),
    glossary: customGlossarySchema.optional(),
    customPrompt: z.string().trim().max(RESPONSE_PROMPT_MAX_LENGTH).optional(),
    persona: z
      .enum([
        "balanced",
        "gentle_tutor",
        "sharp_professor",
        "devils_advocate",
        "cross_examiner",
        "historical_author",
        "code_switched_friend",
      ])
      .optional(),
  }),
  z.object({
    type: z.literal("reply.stop"),
    replyId: z.string().trim().min(1).max(64),
  }),
  z.object({
    type: z.literal("segment.played"),
    replyId: z.string().trim().min(1).max(64),
    segmentId: z.string().trim().min(1).max(64),
  }),
]);

export interface SttSession {
  sendAudio(pcm16k: Buffer): void;
  endSpeech(): void;
  close(): void;
}

export interface SttHandlers {
  onPartial(text: string): void;
  onFinal(text: string): void;
  onError(code: string, message: string): void;
}

export interface TtsSynthesizeOptions {
  signal: AbortSignal;
  voice?: VoiceSettings;
  glossary?: CustomGlossaryEntry[];
  onAudio(pcm24k: Buffer): void;
  onError?(err: Error): void;
}

export interface TtsStreamSession {
  sendText(text: string): void;
  finish(): Promise<void>;
  abort(): void;
}

export interface VoiceProviders {
  openStt(
    params: { languageCode: string; keyterms: string[]; apiKey: string },
    handlers: SttHandlers
  ): SttSession;
  streamChat(
    params: {
      systemPrompt: string;
      messages: Message[];
      signal: AbortSignal;
      apiKey: string;
    },
    onDelta: (delta: string) => void
  ): Promise<void>;
  synthesizeSegment(text: string, apiKey: string, options: TtsSynthesizeOptions): Promise<void>;
  openTtsStream?(apiKey: string, options: TtsSynthesizeOptions): TtsStreamSession;
}

export interface VoiceGatewayDeps {
  config: AppConfig;
  workflow: ReturnType<typeof createMemoryWorkflow>;
  providers?: VoiceProviders;
  idleTimeoutMs?: number;
  maxAudioFrameBytes?: number;
  authService?: AuthService;
}

type HeaderWebSocketConstructor = new (
  url: string,
  options?: { headers?: Record<string, string> }
) => WebSocket;

export function openSarvamWebSocket(url: string, apiKey: string): WebSocket {
  const WS = globalThis.WebSocket as unknown as HeaderWebSocketConstructor;
  return new WS(url, {
    headers: { "api-subscription-key": apiKey },
  });
}

export function wsDataToString(data: unknown): string {
  if (typeof data === "string") return data;
  if (data instanceof ArrayBuffer) return Buffer.from(data).toString("utf8");
  if (ArrayBuffer.isView(data)) {
    return Buffer.from(data.buffer, data.byteOffset, data.byteLength).toString("utf8");
  }
  return String(data);
}

export function rawDataToBuffer(data: RawData): Buffer {
  if (Buffer.isBuffer(data)) return data;
  if (Array.isArray(data)) return Buffer.concat(data);
  if (data instanceof ArrayBuffer) return Buffer.from(data);
  return Buffer.from(String(data));
}

export function parseOwnerCookie(cookieHeader: string | undefined): string | null {
  if (!cookieHeader) return null;
  for (const part of cookieHeader.split(";")) {
    const match = part.trim().match(COOKIE_RE);
    if (match) return match[1];
  }
  return null;
}

export function isAllowedOrigin(req: IncomingMessage, config: AppConfig): boolean {
  const origin = req.headers.origin;
  if (!origin) {
    return !config.isProduction;
  }
  let parsed: URL;
  try {
    parsed = new URL(origin);
  } catch {
    return false;
  }
  const host = req.headers.host;
  if (host && parsed.host === host) {
    return true;
  }
  if (!config.isProduction) {
    const devHosts = new Set([
      "localhost:5173",
      "127.0.0.1:5173",
      `localhost:${config.port}`,
      `127.0.0.1:${config.port}`,
    ]);
    return devHosts.has(parsed.host);
  }
  return false;
}

export function rejectUpgrade(socket: Duplex, status: number, text: string): void {
  try {
    socket.write(
      `HTTP/1.1 ${status} ${text}\r\nConnection: close\r\nContent-Type: text/plain\r\n\r\n${text}`
    );
  } catch {
    // ignore broken pipe
  }
  socket.destroy();
}
