import type {
  BookReferenceLink,
  CitationCheck,
  CustomGlossaryEntry,
  Message,
  SocraticPersonaId,
  SpokenSegment,
  TurnMode,
  VoiceClientEvent,
  VoiceServerEvent,
  VoiceSessionState,
  VoiceSettings,
} from "@book-tale/shared";
import { toWireGlossary, useVoiceSettingsStore } from "./stores/useVoiceSettingsStore";

export interface VoiceTurnContext {
  mode?: TurnMode;
  groupCode?: string;
  useMemory?: boolean;
  messages?: Message[];
  interruptedSegment?: SpokenSegment;
  voice?: VoiceSettings;
  glossary?: CustomGlossaryEntry[];
  customPrompt?: string;
  persona?: SocraticPersonaId;
}

export interface VoiceClientCallbacks {
  onState(state: VoiceSessionState): void;
  onPartial(turnId: string, text: string): void;
  onFinal(turnId: string, text: string): void;
  onSegment(replyId: string, segment: SpokenSegment): void;
  onComplete(
    replyId: string,
    interrupted: boolean,
    grounding?: CitationCheck,
    verseRefs?: BookReferenceLink[]
  ): void;
  onError(code: string, message: string): void;
}

export interface VoiceClient {
  startTurn(context: VoiceTurnContext): Promise<void>;
  endTurn(): void;
  startDigest(context: VoiceTurnContext): Promise<void>;
  stopReply(): SpokenSegment | undefined;
  dispose(): void;
}

/**
 * Merges incoming raw little-endian 16-bit PCM bytes with an optional leftover
 * trailing byte from the previous frame so odd-byte splits never drop or shift samples.
 */
export function mergePcm16Bytes(
  pendingByte: number | null,
  chunk: ArrayBuffer
): { samples: Int16Array; pendingByte: number | null } {
  const incoming = new Uint8Array(chunk);
  const totalLen = (pendingByte === null ? 0 : 1) + incoming.byteLength;
  if (totalLen < 2) {
    return {
      samples: new Int16Array(0),
      pendingByte: totalLen === 1 ? (pendingByte ?? incoming[0]) : null,
    };
  }
  const combined = new Uint8Array(totalLen);
  if (pendingByte !== null) {
    combined[0] = pendingByte;
    combined.set(incoming, 1);
  } else {
    combined.set(incoming, 0);
  }
  const evenLen = totalLen - (totalLen % 2);
  const nextPending = totalLen % 2 === 1 ? combined[totalLen - 1] : null;
  const view = new Int16Array(combined.buffer, 0, evenLen / 2);
  return { samples: view, pendingByte: nextPending };
}

function makeId(): string {
  return typeof crypto !== "undefined" && typeof crypto.randomUUID === "function"
    ? crypto.randomUUID()
    : `${Date.now()}-${Math.random().toString(16).slice(2)}`;
}

export function createVoiceClient(bookId: string, callbacks: VoiceClientCallbacks): VoiceClient {
  let ws: WebSocket | null = null;
  let connectPromise: Promise<WebSocket> | null = null;
  let disposed = false;

  // Capture state
  let micStream: MediaStream | null = null;
  let captureCtx: AudioContext | null = null;
  let workletNode: AudioWorkletNode | null = null;
  let activeTurnId: string | null = null;

  // Playback state
  let playCtx: AudioContext | null = null;
  let nextPlayTime = 0;
  let pendingPcmByte: number | null = null;
  const activeSources = new Set<AudioBufferSourceNode>();
  let activeReplyId: string | null = null;
  let ackReplyId: string | null = null;
  let currentSegment: SpokenSegment | null = null;
  let endedSegmentIds = new Set<string>();
  let pendingChunksBySegment = new Map<string, number>();
  let ackedSegmentIds = new Set<string>();
  let lastHeardSegment: SpokenSegment | null = null;
  let stoppedReplyId: string | null = null;

  const maybeAckSegment = (replyId: string, segmentId: string) => {
    if (!ws || replyId !== ackReplyId) return;
    if (ackedSegmentIds.has(segmentId) || !endedSegmentIds.has(segmentId)) return;
    const remaining = pendingChunksBySegment.get(segmentId) ?? 0;
    if (remaining > 0) return;
    ackedSegmentIds.add(segmentId);
    sendJson(ws, {
      type: "segment.played",
      replyId,
      segmentId,
    });
  };

  const createAudioContext = (): AudioContext => {
    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    return new AudioCtx();
  };

  const sendJson = (socket: WebSocket, event: VoiceClientEvent) => {
    if (socket.readyState === WebSocket.OPEN) {
      socket.send(JSON.stringify(event));
    }
  };

  const ensurePlaybackCtx = () => {
    if (!playCtx || playCtx.state === "closed") {
      // Use native hardware rate so Web Audio handles clean resampling of 24 kHz buffers.
      playCtx = createAudioContext();
      nextPlayTime = playCtx.currentTime;
    }
    if (playCtx.state === "suspended") {
      void playCtx.resume().catch(() => {});
    }
    return playCtx;
  };

  const clearAudioQueue = () => {
    for (const source of activeSources) {
      try {
        source.stop();
        source.disconnect();
      } catch {
        // ignore already stopped
      }
    }
    activeSources.clear();
    pendingPcmByte = null;
    pendingChunksBySegment.clear();
    ackedSegmentIds.clear();
    endedSegmentIds.clear();
    if (playCtx && playCtx.state !== "closed") {
      nextPlayTime = playCtx.currentTime;
    }
  };

  const enqueuePcm24k = (pcmBuffer: ArrayBuffer) => {
    if (!activeReplyId || activeReplyId === stoppedReplyId || pcmBuffer.byteLength === 0) {
      return;
    }
    const merged = mergePcm16Bytes(pendingPcmByte, pcmBuffer);
    pendingPcmByte = merged.pendingByte;
    const samples = merged.samples.length;
    if (samples === 0) return;

    const ctx = ensurePlaybackCtx();
    const audioBuffer = ctx.createBuffer(1, samples, 24000);
    const channelData = audioBuffer.getChannelData(0);
    for (let i = 0; i < samples; i += 1) {
      channelData[i] = merged.samples[i] / 0x8000;
    }

    const source = ctx.createBufferSource();
    source.buffer = audioBuffer;
    source.connect(ctx.destination);

    // 100 ms initial jitter lead-in prevents micro-pops across streamed chunks.
    const startAt = Math.max(ctx.currentTime + 0.1, nextPlayTime);
    nextPlayTime = startAt + audioBuffer.duration;
    const replyIdForChunk = activeReplyId;
    const segmentForChunk = currentSegment;

    if (segmentForChunk) {
      lastHeardSegment = segmentForChunk;
      pendingChunksBySegment.set(
        segmentForChunk.segmentId,
        (pendingChunksBySegment.get(segmentForChunk.segmentId) ?? 0) + 1
      );
    }

    activeSources.add(source);
    source.onended = () => {
      activeSources.delete(source);
      if (replyIdForChunk && segmentForChunk) {
        const nextCount = Math.max(
          0,
          (pendingChunksBySegment.get(segmentForChunk.segmentId) ?? 1) - 1
        );
        pendingChunksBySegment.set(segmentForChunk.segmentId, nextCount);
        maybeAckSegment(replyIdForChunk, segmentForChunk.segmentId);
      }
    };
    source.start(startAt);
  };

  const stopMicCapture = () => {
    if (workletNode) {
      workletNode.port.onmessage = null;
      try {
        workletNode.disconnect();
      } catch {
        // ignore
      }
      workletNode = null;
    }
    if (micStream) {
      for (const track of micStream.getTracks()) track.stop();
      micStream = null;
    }
    if (captureCtx && captureCtx.state !== "closed") {
      void captureCtx.close();
      captureCtx = null;
    }
  };

  const connect = (): Promise<WebSocket> => {
    if (disposed) return Promise.reject(new Error("Voice client disposed."));
    if (ws && ws.readyState === WebSocket.OPEN) return Promise.resolve(ws);
    if (connectPromise) return connectPromise;

    const proto = location.protocol === "https:" ? "wss:" : "ws:";
    const url = `${proto}//${location.host}/api/voice?bookId=${encodeURIComponent(bookId)}`;

    connectPromise = new Promise<WebSocket>((resolve, reject) => {
      const socket = new WebSocket(url);
      socket.binaryType = "arraybuffer";
      let settled = false;

      socket.addEventListener("open", () => {
        if (disposed) {
          socket.close();
          reject(new Error("Voice client disposed."));
          return;
        }
        settled = true;
        ws = socket;
        connectPromise = null;
        resolve(socket);
      });

      socket.addEventListener("message", (event) => {
        if (disposed) return;
        if (event.data instanceof ArrayBuffer) {
          enqueuePcm24k(event.data);
          return;
        }
        let parsed: VoiceServerEvent;
        try {
          parsed = JSON.parse(String(event.data)) as VoiceServerEvent;
        } catch {
          return;
        }
        switch (parsed.type) {
          case "session.state":
            callbacks.onState(parsed.state);
            break;
          case "transcript.partial":
            callbacks.onPartial(parsed.turnId, parsed.text);
            break;
          case "transcript.final":
            callbacks.onFinal(parsed.turnId, parsed.text);
            break;
          case "reply.segment":
            if (parsed.replyId === stoppedReplyId) return;
            if (activeReplyId !== parsed.replyId) {
              activeReplyId = parsed.replyId;
              ackReplyId = parsed.replyId;
              stoppedReplyId = null;
              lastHeardSegment = null;
              pendingPcmByte = null;
              endedSegmentIds = new Set<string>();
              pendingChunksBySegment = new Map<string, number>();
              ackedSegmentIds = new Set<string>();
            }
            currentSegment = parsed.segment;
            callbacks.onSegment(parsed.replyId, parsed.segment);
            break;
          case "reply.segment_end":
            if (parsed.replyId === ackReplyId) {
              endedSegmentIds.add(parsed.segmentId);
              // Audio can finish before segment_end arrives; ack immediately if drained.
              maybeAckSegment(parsed.replyId, parsed.segmentId);
            }
            break;
          case "reply.complete":
            if (parsed.replyId === activeReplyId) {
              activeReplyId = null;
              currentSegment = null;
              pendingPcmByte = null;
            }
            callbacks.onComplete(parsed.replyId, parsed.interrupted, parsed.grounding, parsed.verseRefs);
            break;
          case "error":
            if (parsed.replyId && parsed.replyId === activeReplyId) {
              activeReplyId = null;
              ackReplyId = null;
              currentSegment = null;
              pendingPcmByte = null;
              pendingChunksBySegment.clear();
              ackedSegmentIds.clear();
              endedSegmentIds.clear();
            }
            callbacks.onError(parsed.code, parsed.message);
            break;
        }
      });

      socket.addEventListener("error", () => {
        if (!settled) {
          settled = true;
          connectPromise = null;
          reject(new Error("Could not connect to voice server."));
        } else {
          callbacks.onError("WS_ERROR", "Voice connection lost. You can keep typing.");
        }
      });

      socket.addEventListener("close", () => {
        const hadActiveInteraction = Boolean(activeTurnId || activeReplyId);
        if (ws === socket) ws = null;
        connectPromise = null;
        activeTurnId = null;
        activeReplyId = null;
        currentSegment = null;
        pendingPcmByte = null;
        stopMicCapture();
        if (!settled) {
          settled = true;
          reject(new Error("Voice connection closed before opening."));
        } else if (!disposed) {
          if (hadActiveInteraction) {
            callbacks.onError(
              "WS_CLOSED",
              "Voice connection dropped mid-turn. Reconnect by tapping Speak again or continue typing."
            );
          }
          callbacks.onState("ready");
        }
      });
    });

    return connectPromise;
  };

  const stopReplyInternal = (): SpokenSegment | undefined => {
    const heard = lastHeardSegment ?? currentSegment ?? undefined;
    const replyToStop = activeReplyId;
    if (replyToStop) {
      stoppedReplyId = replyToStop;
    }
    activeReplyId = null;
    ackReplyId = null;
    currentSegment = null;
    clearAudioQueue();
    if (ws && replyToStop) {
      sendJson(ws, { type: "reply.stop", replyId: replyToStop });
    }
    return heard;
  };

  return {
    async startTurn(context) {
      if (!navigator.mediaDevices?.getUserMedia || typeof AudioWorkletNode === "undefined") {
        throw new Error(
          "Microphone capture is not supported in this browser. You can keep typing."
        );
      }
      stopReplyInternal();
      ensurePlaybackCtx();
      const socket = await connect();

      const stream = await navigator.mediaDevices.getUserMedia({
        audio: {
          echoCancellation: true,
          noiseSuppression: true,
          autoGainControl: true,
          channelCount: 1,
        },
      });
      if (disposed) {
        for (const track of stream.getTracks()) track.stop();
        return;
      }

      try {
        const audioCtx = createAudioContext();
        if (audioCtx.state === "suspended") {
          await audioCtx.resume().catch(() => {});
        }
        await audioCtx.audioWorklet.addModule("/audio/pcm-processor.js");
        const source = audioCtx.createMediaStreamSource(stream);
        const node = new AudioWorkletNode(audioCtx, "pcm-16k-processor");
        const turnId = makeId();
        activeTurnId = turnId;
        micStream = stream;
        captureCtx = audioCtx;
        workletNode = node;
        lastHeardSegment = null;
        stoppedReplyId = null;

        const glossary =
          context.glossary ?? toWireGlossary(useVoiceSettingsStore.getState().glossary);
        sendJson(socket, {
          type: "turn.start",
          turnId,
          language: context.voice?.languageCode ?? "en-IN",
          mode: context.mode ?? "debate",
          ...(context.groupCode ? { groupCode: context.groupCode } : {}),
          ...(context.useMemory !== undefined ? { useMemory: context.useMemory } : {}),
          ...(context.messages ? { messages: context.messages } : {}),
          ...(context.interruptedSegment ? { interruptedSegment: context.interruptedSegment } : {}),
          ...(context.voice ? { voice: context.voice } : {}),
          ...(glossary.length > 0 ? { glossary } : {}),
          ...(context.customPrompt?.trim() ? { customPrompt: context.customPrompt.trim() } : {}),
          ...(context.persona && context.persona !== "balanced" ? { persona: context.persona } : {}),
        });

        node.port.onmessage = (event) => {
          if (disposed || activeTurnId !== turnId || !ws || ws.readyState !== WebSocket.OPEN) {
            return;
          }
          ws.send(event.data as ArrayBuffer);
        };
        source.connect(node);
      } catch (err) {
        for (const track of stream.getTracks()) track.stop();
        stopMicCapture();
        throw err;
      }
    },

    endTurn() {
      const turnId = activeTurnId;
      if (workletNode && ws && ws.readyState === WebSocket.OPEN) {
        try {
          workletNode.port.postMessage("flush");
        } catch {
          // ignore flush errors
        }
      }
      const socket = ws;
      // Allow any flushed tail frame to be delivered before closing capture & ending turn.
      window.setTimeout(() => {
        // A newer turn may have started during the flush window; leave it alone.
        if (activeTurnId !== turnId) return;
        activeTurnId = null;
        stopMicCapture();
        if (socket && turnId) {
          sendJson(socket, { type: "turn.end", turnId });
        }
      }, 25);
    },

    async startDigest(context) {
      stopReplyInternal();
      ensurePlaybackCtx();
      const socket = await connect();
      stoppedReplyId = null;
      lastHeardSegment = null;
      const glossary =
        context.glossary ?? toWireGlossary(useVoiceSettingsStore.getState().glossary);
      sendJson(socket, {
        type: "turn.text",
        turnId: makeId(),
        text: "Deliver the spoken briefing.",
        mode: "digest",
        ...(context.groupCode ? { groupCode: context.groupCode } : {}),
        ...(context.useMemory !== undefined ? { useMemory: context.useMemory } : {}),
        ...(context.voice ? { voice: context.voice } : {}),
        ...(glossary.length > 0 ? { glossary } : {}),
        ...(context.customPrompt?.trim() ? { customPrompt: context.customPrompt.trim() } : {}),
      });
    },

    stopReply() {
      if (activeTurnId) {
        const turnId = activeTurnId;
        activeTurnId = null;
        stopMicCapture();
        if (ws) sendJson(ws, { type: "turn.end", turnId });
      }
      return stopReplyInternal();
    },

    dispose() {
      disposed = true;
      activeTurnId = null;
      stopMicCapture();
      clearAudioQueue();
      if (playCtx && playCtx.state !== "closed") {
        void playCtx.close();
        playCtx = null;
      }
      if (ws) {
        try {
          ws.close();
        } catch {
          // ignore
        }
        ws = null;
      }
    },
  };
}
