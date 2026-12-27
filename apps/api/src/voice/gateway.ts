import { randomUUID } from "node:crypto";
import type { Server as HttpServer, IncomingMessage } from "node:http";
import type { Duplex } from "node:stream";
import type {
  Book,
  BookReferenceLink,
  CitationCheck,
  CustomGlossaryEntry,
  Message,
  SourcePassage,
  SpokenSegment,
  SocraticPersonaId,
  TurnMode,
  VoiceServerEvent,
  VoiceSettings,
} from "@book-tale/shared";
import { WebSocketServer, type WebSocket as WsSocket } from "ws";
import { books } from "../books.js";
import { buildSystemPrompt, generateDigest, splitSpokenSegments } from "../debate.js";
import { verifyReply } from "../grounding.js";
import {
  deriveGroupHash,
  logMemoryError,
  recallGroupMemory,
  recallReaderMemory,
} from "../memory.js";
import { metrics } from "../observability/metrics.js";
import { getUpload, selectPassages } from "../uploads.js";
import { hasSessionSarvamKey, resolveSarvamKey } from "../userKeys.js";
import { fetchVisvarupaVerses } from "../visvarupa.js";
import { DEFAULT_VOICE_SETTINGS, resolveVoiceSettings } from "../voiceCatalog.js";
import {
  clientEventSchema,
  DEFAULT_IDLE_TIMEOUT_MS,
  isAllowedOrigin,
  MAX_AUDIO_FRAME_BYTES,
  MAX_TURNS_PER_MINUTE,
  MAX_UTTERANCE_MS,
  parseOwnerCookie,
  rawDataToBuffer,
  rejectUpgrade,
  type SttSession,
  type VoiceGatewayDeps,
} from "./protocol.js";
import { createDemoProviders, createSarvamProviders } from "./providers.js";
import { extractCompleteSentence } from "./sentenceSplitter.js";

function defaultKeyterms(book: Book): string[] {
  const base = [book.title, book.author, ...(book.keyterms ?? [])];
  return [...new Set(base.map((item) => item.trim()).filter(Boolean))].slice(0, 25);
}

interface TurnContext {
  turnId: string;
  mode: TurnMode;
  groupCode?: string;
  useMemory?: boolean;
  messages: Message[];
  interruptedSegment?: SpokenSegment;
  voice: VoiceSettings;
  glossary?: CustomGlossaryEntry[];
  customPrompt?: string;
  persona?: SocraticPersonaId;
}

export function attachVoiceGateway(
  server: HttpServer,
  deps: VoiceGatewayDeps
): { closeAll(): Promise<void> } {
  const { config, workflow } = deps;
  const providers =
    deps.providers ??
    (config.sarvamMode === "live" ? createSarvamProviders() : createDemoProviders());
  const idleTimeoutMs = deps.idleTimeoutMs ?? DEFAULT_IDLE_TIMEOUT_MS;
  const maxAudioFrameBytes = deps.maxAudioFrameBytes ?? MAX_AUDIO_FRAME_BYTES;

  const wss = new WebSocketServer({
    noServer: true,
    maxPayload: Math.max(maxAudioFrameBytes, 64_000),
  });
  const sessions = new Set<() => void>();

  const onUpgrade = (req: IncomingMessage, socket: Duplex, head: Buffer) => {
    let url: URL;
    try {
      url = new URL(req.url || "/", `http://${req.headers.host || "127.0.0.1"}`);
    } catch {
      rejectUpgrade(socket, 400, "Bad Request");
      return;
    }
    if (url.pathname !== "/api/voice") return;

    if (!isAllowedOrigin(req, config)) {
      rejectUpgrade(socket, 403, "Forbidden");
      return;
    }
    const bookId = url.searchParams.get("bookId")?.trim() || "";
    if (!bookId || bookId.length > 160) {
      rejectUpgrade(socket, 400, "Bad Request");
      return;
    }

    void (async () => {
      try {
        let owner: string | null = null;
        if (deps.authService?.enabled) {
          const user = await deps.authService.resolveFromCookieHeader(req.headers.cookie);
          owner = user?.id ?? null;
        } else {
          owner = parseOwnerCookie(req.headers.cookie);
        }
        if (!owner) {
          rejectUpgrade(socket, 401, "Unauthorized");
          return;
        }
        const uploaded = await getUpload(owner, bookId);
        const book = books.find((item) => item.id === bookId) || uploaded?.book;
        if (!book) {
          rejectUpgrade(socket, 404, "Not Found");
          return;
        }
        wss.handleUpgrade(req, socket, head, (ws) => {
          handleSession(ws, owner, book, uploaded?.pages ?? []);
        });
      } catch (error) {
        logMemoryError("voice-upgrade", error);
        rejectUpgrade(socket, 500, "Internal Server Error");
      }
    })();
  };

  function handleSession(ws: WsSocket, owner: string, book: Book, uploadPages: SourcePassage[]) {
    let activeTurn: TurnContext | null = null;
    let activeStt: SttSession | null = null;
    let turnEndSent = false;
    let utteranceTimer: NodeJS.Timeout | undefined;
    let idleTimer: NodeJS.Timeout | undefined;
    let activeReplyId: string | null = null;
    let activeReplyAbort: AbortController | null = null;
    const recentTurnTimestamps: number[] = [];
    const seenTurnIds = new Set<string>();
    const playedSegmentsByReply = new Map<string, Set<string>>();
    let closed = false;

    const recordTurnId = (turnId: string): boolean => {
      if (seenTurnIds.has(turnId)) return false;
      seenTurnIds.add(turnId);
      if (seenTurnIds.size > 64) {
        const oldest = seenTurnIds.values().next().value;
        if (oldest !== undefined) seenTurnIds.delete(oldest);
      }
      return true;
    };

    const sanitizeHistory = (rawMessages: Message[] | undefined): Message[] => {
      const sanitized: Message[] = [];
      for (const msg of rawMessages ?? []) {
        const expectedRole = sanitized.length % 2 === 0 ? "user" : "assistant";
        if (msg.role === expectedRole) sanitized.push(msg);
      }
      if (sanitized.at(-1)?.role === "user") {
        sanitized.pop();
      }
      return sanitized;
    };

    const ensureLiveApiKey = (turnId: string): string | null => {
      const activeApiKey = resolveSarvamKey(owner, config.sarvamApiKey);
      if (config.sarvamMode === "live" && !activeApiKey) {
        sendEvent({
          type: "error",
          code: "TTS_CONFIG_ERROR",
          message: "Add a Sarvam API key in Voice settings or .env to use live voice.",
          turnId,
        });
        sendEvent({ type: "session.state", state: "ready" });
        return null;
      }
      return activeApiKey;
    };

    const sendEvent = (event: VoiceServerEvent) => {
      if (closed || ws.readyState !== ws.OPEN) return;
      ws.send(JSON.stringify(event));
    };

    const sendBinary = (pcm: Buffer) => {
      if (closed || ws.readyState !== ws.OPEN || pcm.length === 0) return;
      ws.send(pcm, { binary: true });
    };

    const resetIdleTimer = () => {
      if (idleTimer) clearTimeout(idleTimer);
      idleTimer = setTimeout(() => {
        sendEvent({
          type: "error",
          code: "IDLE_TIMEOUT",
          message: "Voice session timed out due to inactivity.",
        });
        cleanup();
      }, idleTimeoutMs);
      idleTimer.unref?.();
    };

    const clearTurn = () => {
      if (utteranceTimer) {
        clearTimeout(utteranceTimer);
        utteranceTimer = undefined;
      }
      if (activeStt) {
        activeStt.close();
        activeStt = null;
      }
      activeTurn = null;
      turnEndSent = false;
    };

    const stopActiveReply = (emitInterrupted: boolean) => {
      const prevReplyId = activeReplyId;
      activeReplyId = null;
      if (activeReplyAbort) {
        activeReplyAbort.abort();
        activeReplyAbort = null;
      }
      if (emitInterrupted && prevReplyId) {
        metrics.incVoiceTurn("interrupted");
        sendEvent({ type: "reply.complete", replyId: prevReplyId, interrupted: true });
        sendEvent({ type: "session.state", state: "ready" });
      }
    };

    const checkRateLimit = (): boolean => {
      const now = Date.now();
      while (recentTurnTimestamps.length > 0 && now - recentTurnTimestamps[0] > 60_000) {
        recentTurnTimestamps.shift();
      }
      if (recentTurnTimestamps.length >= MAX_TURNS_PER_MINUTE) {
        sendEvent({
          type: "error",
          code: "RATE_LIMITED",
          message: "Too many voice turns. Please wait a moment.",
        });
        return false;
      }
      recentTurnTimestamps.push(now);
      return true;
    };

    const cleanup = () => {
      if (closed) return;
      closed = true;
      sessions.delete(cleanup);
      metrics.setActiveWsConnections(sessions.size);
      if (idleTimer) clearTimeout(idleTimer);
      clearTurn();
      stopActiveReply(false);
      try {
        ws.close();
      } catch {
        // ignore
      }
    };

    sessions.add(cleanup);
    metrics.setActiveWsConnections(sessions.size);
    resetIdleTimer();
    sendEvent({ type: "session.state", state: "ready" });

    const runReply = async (ctx: TurnContext, userText: string) => {
      stopActiveReply(false);
      const replyId = randomUUID();
      const abort = new AbortController();
      let failedWithTtsError = false;
      activeReplyId = replyId;
      activeReplyAbort = abort;
      sendEvent({ type: "session.state", state: "responding" });

      const isCurrent = () => !closed && activeReplyId === replyId && !abort.signal.aborted;
      const defaultEvidenceIds = undefined;

      try {
        let assembledText = "";
        let grounding: CitationCheck | undefined;
        let verseRefs: BookReferenceLink[] = [];

        const activeApiKey = resolveSarvamKey(owner, config.sarvamApiKey);
        if (config.sarvamMode === "live" && !activeApiKey) {
          throw new Error(
            "TTS_CONFIG_ERROR: Add a Sarvam API key in Voice settings or .env to use live voice."
          );
        }
        if (ctx.mode === "digest") {
          const useGroup = Boolean(
            ctx.groupCode && book.source === "sample" && config.hindsightMode !== "off"
          );
          const groupKey = useGroup ? deriveGroupHash(ctx.groupCode!) : undefined;
          const groupRevision = useGroup
            ? await workflow.groupRevision(ctx.groupCode!, book.id)
            : undefined;
          if (!isCurrent()) return;
          const sources = book.source === "upload" ? uploadPages.slice(0, 5) : [];
          const digest = await generateDigest(book, sources, {
            mode: config.sarvamMode,
            groupKey,
            groupRevision,
            apiKey: activeApiKey,
            skipCache: hasSessionSarvamKey(owner) || Boolean(ctx.customPrompt),
            customPrompt: ctx.customPrompt,
            resolveGroupTensions: useGroup
              ? () => workflow.groupTensions(ctx.groupCode!, book.id, abort.signal)
              : undefined,
            signal: abort.signal,
          });
          if (!isCurrent()) return;
          grounding = digest.grounding;
          assembledText = digest.script;

          const resolvedVoice = resolveVoiceSettings(ctx.voice);
          let digestTtsError: Error | null = null;
          const digestTtsStream =
            digest.segments.length > 0 &&
            resolvedVoice.ttsModel !== "bulbul:v4-pro" &&
            providers.openTtsStream
              ? providers.openTtsStream(activeApiKey, {
                  signal: abort.signal,
                  voice: resolvedVoice,
                  glossary: ctx.glossary,
                  onAudio: (pcm) => {
                    if (isCurrent()) sendBinary(pcm);
                  },
                  onError: (err) => {
                    if (!digestTtsError) {
                      digestTtsError = err;
                      failedWithTtsError = true;
                      abort.abort();
                    }
                  },
                })
              : null;

          if (digestTtsStream) {
            for (const segment of digest.segments) {
              if (digestTtsError) {
                digestTtsStream.abort();
                throw digestTtsError;
              }
              if (!isCurrent()) {
                digestTtsStream.abort();
                return;
              }
              sendEvent({ type: "reply.segment", replyId, segment });
              digestTtsStream.sendText(segment.text);
            }
            if (digestTtsError) {
              digestTtsStream.abort();
              throw digestTtsError;
            }
            try {
              await digestTtsStream.finish();
            } catch (err) {
              failedWithTtsError = true;
              throw digestTtsError ?? err;
            }
            if (digestTtsError) throw digestTtsError;
            if (!isCurrent()) return;
            for (const segment of digest.segments) {
              sendEvent({ type: "reply.segment_end", replyId, segmentId: segment.segmentId });
            }
          } else {
            for (const segment of digest.segments) {
              if (!isCurrent()) return;
              sendEvent({ type: "reply.segment", replyId, segment });
              await providers.synthesizeSegment(segment.text, activeApiKey, {
                signal: abort.signal,
                voice: ctx.voice,
                glossary: ctx.glossary,
                onAudio: (pcm) => {
                  if (isCurrent()) sendBinary(pcm);
                },
              });
              if (!isCurrent()) return;
              sendEvent({ type: "reply.segment_end", replyId, segmentId: segment.segmentId });
            }
          }
        } else {
          const nextMessages: Message[] = [
            ...ctx.messages.slice(-23),
            { role: "user", content: userText },
          ];
          const userQuery = nextMessages
            .filter((m) => m.role === "user")
            .slice(-3)
            .map((m) => m.content)
            .join(" ");
          const sources = book.source === "upload" ? selectPassages(uploadPages, userQuery) : [];

          const recallEnabled = config.hindsightMode !== "off" && ctx.useMemory !== false;
          const [readerMemories, groupMemories, fetchedVerseRefs] = await Promise.all([
            recallEnabled
              ? recallReaderMemory(owner, book.id, userText, workflow.adapter, abort.signal)
              : Promise.resolve([] as Awaited<ReturnType<typeof recallReaderMemory>>),
            recallEnabled && book.source === "sample" && ctx.groupCode
              ? recallGroupMemory(ctx.groupCode, book.id, userText, workflow.adapter, abort.signal)
              : Promise.resolve([] as Awaited<ReturnType<typeof recallGroupMemory>>),
            book.mcpCorpus
              ? fetchVisvarupaVerses(book, userText, { signal: abort.signal })
              : Promise.resolve([]),
          ]);
          if (!isCurrent()) return;
          verseRefs = fetchedVerseRefs;

          const systemPrompt = buildSystemPrompt(book, sources, {
            interruptedSegment: ctx.interruptedSegment,
            isFirstTurn: nextMessages.length === 1,
            readerMemories,
            groupMemories,
            verseRefs,
            customPrompt: ctx.customPrompt,
            persona: ctx.persona,
          });

          let sentenceBuf = "";
          let segIndex = 0;
          let ttsError: unknown = null;
          let ttsQueue = Promise.resolve();
          const emittedSegments: SpokenSegment[] = [];
          const resolvedVoice = resolveVoiceSettings(ctx.voice);
          const ttsStream =
            resolvedVoice.ttsModel !== "bulbul:v4-pro" && providers.openTtsStream
              ? providers.openTtsStream(activeApiKey, {
                  signal: abort.signal,
                  voice: resolvedVoice,
                  glossary: ctx.glossary,
                  onAudio: (pcm) => {
                    if (isCurrent()) sendBinary(pcm);
                  },
                  onError: (err) => {
                    if (!ttsError) {
                      ttsError = err;
                      failedWithTtsError = true;
                      abort.abort();
                    }
                  },
                })
              : null;

          const enqueueSegment = (segmentText: string) => {
            const clean = segmentText.trim();
            if (!clean || !isCurrent()) return;
            segIndex += 1;
            const segment: SpokenSegment = {
              segmentId: `seg-${segIndex}`,
              text: clean,
              ...(defaultEvidenceIds ? { evidenceIds: defaultEvidenceIds } : {}),
            };
            if (ttsStream) {
              emittedSegments.push(segment);
              sendEvent({ type: "reply.segment", replyId, segment });
              ttsStream.sendText(segment.text);
              return;
            }
            ttsQueue = ttsQueue
              .then(async () => {
                if (!isCurrent()) return;
                sendEvent({ type: "reply.segment", replyId, segment });
                await providers.synthesizeSegment(segment.text, activeApiKey, {
                  signal: abort.signal,
                  voice: ctx.voice,
                  glossary: ctx.glossary,
                  onAudio: (pcm) => {
                    if (isCurrent()) sendBinary(pcm);
                  },
                });
                if (!isCurrent()) return;
                sendEvent({ type: "reply.segment_end", replyId, segmentId: segment.segmentId });
              })
              .catch((err) => {
                if (!ttsError) {
                  ttsError = err;
                  failedWithTtsError = true;
                  abort.abort();
                }
              });
          };

          await providers
            .streamChat(
              {
                systemPrompt,
                messages: nextMessages,
                signal: abort.signal,
                apiKey: activeApiKey,
              },
              (delta) => {
                if (!isCurrent()) return;
                assembledText += delta;
                sentenceBuf += delta;
                let extracted = extractCompleteSentence(sentenceBuf);
                while (extracted) {
                  enqueueSegment(extracted.sentence);
                  sentenceBuf = extracted.rest;
                  extracted = extractCompleteSentence(sentenceBuf);
                }
              }
            )
            .catch((err) => {
              ttsStream?.abort();
              if (ttsError) return;
              throw err;
            });

          if (ttsError) throw ttsError;
          if (!isCurrent()) {
            ttsStream?.abort();
            return;
          }
          if (sentenceBuf.trim()) {
            const tailSegments = splitSpokenSegments(sentenceBuf, defaultEvidenceIds);
            for (const seg of tailSegments) enqueueSegment(seg.text);
          }

          if (ttsStream) {
            try {
              await ttsStream.finish();
            } catch (err) {
              const finalErr = ttsError ?? err;
              ttsError = finalErr;
              failedWithTtsError = true;
              throw finalErr;
            }
            if (ttsError) throw ttsError;
            if (isCurrent()) {
              for (const seg of emittedSegments) {
                sendEvent({ type: "reply.segment_end", replyId, segmentId: seg.segmentId });
              }
            }
          } else {
            await ttsQueue;
            if (ttsError) throw ttsError;
          }
          if (!isCurrent()) return;
          grounding = verifyReply(assembledText, sources, book.source === "upload");
        }

        if (!isCurrent()) return;
        activeReplyId = null;
        activeReplyAbort = null;
        metrics.incVoiceTurn("completed");
        sendEvent({
          type: "reply.complete",
          replyId,
          interrupted: false,
          ...(grounding ? { grounding } : {}),
          ...(verseRefs.length > 0 ? { verseRefs } : {}),
        });
        sendEvent({ type: "session.state", state: "ready" });
      } catch (error) {
        if (activeReplyId !== replyId) return;
        const isConfigError =
          error instanceof Error && error.message.startsWith("TTS_CONFIG_ERROR:");
        if (abort.signal.aborted && !isConfigError && !failedWithTtsError) return;
        logMemoryError("voice-reply", error);
        activeReplyId = null;
        activeReplyAbort = null;
        metrics.incVoiceTurn("error");
        const configDetail = isConfigError
          ? error.message.slice("TTS_CONFIG_ERROR:".length).trim()
          : "";
        sendEvent({
          type: "error",
          code: isConfigError ? "TTS_CONFIG_ERROR" : "REPLY_ERROR",
          message: isConfigError
            ? configDetail ||
              "Voice model or speaker rejected by Sarvam. Check your Voice settings and try again."
            : "Unable to complete spoken reply. You can retry or keep typing.",
          replyId,
        });
        sendEvent({ type: "session.state", state: "ready" });
      }
    };

    ws.on("message", (data, isBinary) => {
      if (closed) return;
      resetIdleTimer();

      if (isBinary) {
        const chunk = rawDataToBuffer(data);
        if (chunk.length > maxAudioFrameBytes) {
          sendEvent({
            type: "error",
            code: "FRAME_TOO_LARGE",
            message: "Audio frame exceeded 500 ms limit.",
          });
          ws.close(1009, "Frame too large");
          cleanup();
          return;
        }
        if (activeStt && !turnEndSent) {
          activeStt.sendAudio(chunk);
        }
        return;
      }

      let rawJson: unknown;
      try {
        rawJson = JSON.parse(rawDataToBuffer(data).toString("utf8"));
      } catch {
        sendEvent({ type: "error", code: "BAD_JSON", message: "Invalid voice event JSON." });
        return;
      }

      const parsed = clientEventSchema.safeParse(rawJson);
      if (!parsed.success) {
        sendEvent({
          type: "error",
          code: "INVALID_EVENT",
          message: "Invalid voice event payload.",
        });
        return;
      }

      const event = parsed.data;
      if (event.type === "segment.played") {
        let acked = playedSegmentsByReply.get(event.replyId);
        if (!acked) {
          acked = new Set<string>();
          playedSegmentsByReply.set(event.replyId, acked);
          if (playedSegmentsByReply.size > 16) {
            const oldest = playedSegmentsByReply.keys().next().value;
            if (oldest !== undefined) playedSegmentsByReply.delete(oldest);
          }
        }
        acked.add(event.segmentId);
        return;
      }

      if (event.type === "reply.stop") {
        if (activeReplyId && event.replyId === activeReplyId) {
          stopActiveReply(true);
        }
        return;
      }

      if (event.type === "turn.start") {
        if (seenTurnIds.has(event.turnId)) return;
        if (!checkRateLimit()) return;
        if (activeReplyId) stopActiveReply(true);
        clearTurn();

        const resolvedVoice = event.voice
          ? resolveVoiceSettings(event.voice)
          : { ...DEFAULT_VOICE_SETTINGS };
        const activeApiKey = ensureLiveApiKey(event.turnId);
        if (activeApiKey === null) return;
        if (!recordTurnId(event.turnId)) return;
        const ctx: TurnContext = {
          turnId: event.turnId,
          mode: event.mode ?? "debate",
          groupCode: event.groupCode,
          useMemory: event.useMemory,
          messages: sanitizeHistory(event.messages),
          interruptedSegment: event.interruptedSegment,
          voice: resolvedVoice,
          glossary: event.glossary,
          customPrompt: event.customPrompt,
          persona: event.persona,
        };
        activeTurn = ctx;
        turnEndSent = false;
        sendEvent({ type: "session.state", state: "listening" });

        activeStt = providers.openStt(
          {
            languageCode: event.voice?.languageCode ?? event.language ?? resolvedVoice.languageCode,
            keyterms: defaultKeyterms(book),
            apiKey: activeApiKey,
          },
          {
            onPartial(text) {
              if (activeTurn?.turnId !== ctx.turnId) return;
              sendEvent({ type: "transcript.partial", turnId: ctx.turnId, text });
            },
            onFinal(text) {
              if (activeTurn?.turnId !== ctx.turnId) return;
              clearTurn();
              const clean = text.trim();
              if (!clean) {
                sendEvent({
                  type: "error",
                  code: "EMPTY_TRANSCRIPT",
                  message: "Didn't catch any speech. Try again or type your reply.",
                  turnId: ctx.turnId,
                });
                sendEvent({ type: "session.state", state: "ready" });
                return;
              }
              sendEvent({ type: "transcript.final", turnId: ctx.turnId, text: clean });
              void runReply(ctx, clean);
            },
            onError(code, message) {
              if (activeTurn?.turnId !== ctx.turnId) return;
              clearTurn();
              sendEvent({ type: "error", code, message, turnId: ctx.turnId });
              sendEvent({ type: "session.state", state: "ready" });
            },
          }
        );

        utteranceTimer = setTimeout(() => {
          if (activeTurn?.turnId === ctx.turnId && activeStt && !turnEndSent) {
            turnEndSent = true;
            sendEvent({ type: "session.state", state: "finalizing" });
            activeStt.endSpeech();
          }
        }, MAX_UTTERANCE_MS);
        utteranceTimer.unref?.();
        return;
      }

      if (event.type === "turn.end") {
        if (!activeTurn || activeTurn.turnId !== event.turnId || turnEndSent) return;
        turnEndSent = true;
        if (utteranceTimer) {
          clearTimeout(utteranceTimer);
          utteranceTimer = undefined;
        }
        sendEvent({ type: "session.state", state: "finalizing" });
        activeStt?.endSpeech();
        return;
      }

      if (event.type === "turn.text") {
        if (seenTurnIds.has(event.turnId)) return;
        if (!checkRateLimit()) return;
        if (activeReplyId) stopActiveReply(true);
        clearTurn();
        if (ensureLiveApiKey(event.turnId) === null) return;
        if (!recordTurnId(event.turnId)) return;
        const ctx: TurnContext = {
          turnId: event.turnId,
          mode: event.mode ?? "debate",
          groupCode: event.groupCode,
          useMemory: event.useMemory,
          messages: sanitizeHistory(event.messages),
          interruptedSegment: event.interruptedSegment,
          voice: event.voice ? resolveVoiceSettings(event.voice) : { ...DEFAULT_VOICE_SETTINGS },
          glossary: event.glossary,
          customPrompt: event.customPrompt,
          persona: event.persona,
        };
        sendEvent({ type: "transcript.final", turnId: event.turnId, text: event.text });
        void runReply(ctx, event.text);
      }
    });

    ws.on("close", cleanup);
    ws.on("error", cleanup);
  }

  server.on("upgrade", onUpgrade);

  return {
    async closeAll() {
      server.off("upgrade", onUpgrade);
      for (const close of [...sessions]) {
        close();
      }
      await new Promise<void>((resolve) => wss.close(() => resolve()));
    },
  };
}
