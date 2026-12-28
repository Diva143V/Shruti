import { useEffect, useMemo, useRef, useState } from "react";
import {
  ArrowUp,
  Bookmark,
  BookmarkCheck,
  BookOpen,
  ChevronDown,
  ChevronUp,
  Headphones,
  Info,
  Loader2,
  RotateCcw,
  Share2,
  Sparkles,
} from "lucide-react";
import type {
  Book,
  DebatePassageSeed,
  DebateResponse,
  DigestResponse,
  JournalCitationSummary,
  Message,
  RecapResponse,
  SpokenSegment,
  VoiceOptionsResponse,
  VoiceSessionState,
  VoiceSettings,
} from "@book-tale/shared";
import {
  consumeDebatePassageSeed,
  getVoiceOptions,
  nominateGroupMemory,
  postDigest,
  postRecap,
  readStoredGroupCode,
  readStoredResponsePrompt,
  readStoredUseMemory,
  readStoredVoiceSettings,
  request,
  retainMemory,
  writeStoredGroupCode,
  writeStoredResponsePrompt,
  writeStoredUseMemory,
  writeStoredVoiceSettings,
} from "../../api";
import { audioEngine } from "../../audio/audioEngine";
import {
  buildBookSignatureVoice,
  isUsingBookSignatureVoice,
  MOOD_LABELS,
  readSoundPrefs,
} from "../../audio/soundPrefs";
import { BookCover } from "../../components/BookCover";
import { BookDialog } from "../../components/BookDialog";
import { SoundMixer } from "../../components/SoundMixer";
import { useSpeechPlayer } from "../../hooks/useSpeechPlayer";
import { useReaderPrefsStore } from "../../stores/useReaderPrefsStore";
import { createVoiceClient, type VoiceClient } from "../../voice";
import { Composer } from "./Composer";
import { DebateSidebar } from "./DebateSidebar";
import { DigestCard } from "./DigestCard";
import { MessageBubble } from "./MessageBubble";
import { RecapModal } from "./RecapModal";
import { ShareGroupModal } from "./ShareGroupModal";
import {
  MAX_MESSAGES,
  getStarterPrompts,
  passageDraft,
  type DebateProps,
  type Turn,
} from "./types";

export function Debate({
  book,
  books,
  health,
  onSelect,
  onEnd,
  onDeleteBook,
  onSaveJournal,
}: DebateProps) {
  const [messages, setMessages] = useState<Turn[]>([]);
  const [passageSeed, setPassageSeed] = useState<DebatePassageSeed | null>(null);
  const [draft, setDraft] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [context, setContext] = useState(false);
  const [thesisCollapsed, setThesisCollapsed] = useState(false);
  const [copiedIndex, setCopiedIndex] = useState<number | null>(null);
  const [savedAtLength, setSavedAtLength] = useState<number | null>(null);
  const [saveStatus, setSaveStatus] = useState("");
  const [recapOpen, setRecapOpen] = useState(false);
  const [recapNote, setRecapNote] = useState("");
  const [aiRecap, setAiRecap] = useState<RecapResponse | null>(null);
  const [recapBusy, setRecapBusy] = useState(false);
  const [recapError, setRecapError] = useState("");
  const persona = useReaderPrefsStore((state) => state.persona);
  const setPersona = useReaderPrefsStore((state) => state.setPersona);
  const [copiedRecap, setCopiedRecap] = useState(false);
  const [exitAfterRecap, setExitAfterRecap] = useState(false);

  // Memory & group controls
  const [useMemory, setUseMemory] = useState(() => readStoredUseMemory());
  const [groupCode, setGroupCode] = useState(() => readStoredGroupCode());
  const [memoryPanelOpen, setMemoryPanelOpen] = useState(false);
  const [shareOpen, setShareOpen] = useState(false);
  const [shareArg, setShareArg] = useState("");
  const [shareQuestion, setShareQuestion] = useState("");
  const [shareStatus, setShareStatus] = useState("");
  const [shareError, setShareError] = useState("");
  const [shareBusy, setShareBusy] = useState(false);

  // Brief Me digest
  const [digest, setDigest] = useState<DigestResponse | null>(null);
  const [spokenDigest, setSpokenDigest] = useState<string | null>(null);
  const [digestBusy, setDigestBusy] = useState(false);
  const [digestError, setDigestError] = useState("");
  const [digestSpeaking, setDigestSpeaking] = useState(false);
  const [interruptedSegment, setInterruptedSegment] = useState<SpokenSegment | undefined>();

  // Voice state
  const [voiceState, setVoiceState] = useState<VoiceSessionState>("ready");
  const [partialCaption, setPartialCaption] = useState("");
  const [micBlocked, setMicBlocked] = useState(false);
  const [voiceStreamText, setVoiceStreamText] = useState("");
  const [voiceOptions, setVoiceOptions] = useState<VoiceOptionsResponse | null>(null);
  const [voiceSettings, setVoiceSettings] = useState<VoiceSettings>(() => readStoredVoiceSettings());
  const [responsePrompt, setResponsePrompt] = useState<string>(() => readStoredResponsePrompt());
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const stopPreviewRef = useRef<(() => void) | null>(null);
  const speech = useSpeechPlayer();

  const controller = useRef<AbortController | null>(null);
  const digestController = useRef<AbortController | null>(null);
  const recapController = useRef<AbortController | null>(null);
  const voiceClientRef = useRef<VoiceClient | null>(null);
  const messagesRef = useRef<Turn[]>([]);
  const pendingVoiceUserRef = useRef<string | null>(null);
  const pendingVoiceModeRef = useRef<"debate" | "digest">("debate");
  const awaitingDigestReplyRef = useRef(false);
  const digestReplyIdsRef = useRef(new Set<string>());
  const focusComposerAfterStopRef = useRef(false);
  const voiceAssembledRef = useRef("");
  const threadEnd = useRef<HTMLDivElement>(null);
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const recapInputRef = useRef<HTMLTextAreaElement>(null);

  messagesRef.current = messages;

  const starterPrompts = useMemo(
    () =>
      book.starterPrompts && book.starterPrompts.length === 3
        ? book.starterPrompts
        : getStarterPrompts(book),
    [book]
  );
  const userTurnCount = Math.ceil(messages.length / 2);
  const isComplete = messages.length >= MAX_MESSAGES;
  const remainingChars = 4000 - draft.length;
  const isSavedCurrent = savedAtLength === messages.length && messages.length > 0;
  const activeMode: "demo" | "live" = health?.mode === "live" ? "live" : "demo";
  const memoryEnabled = health?.memoryMode !== "off";
  const validGroupCode =
    book.source === "sample" && groupCode.trim().length >= 4 ? groupCode.trim() : undefined;
  const voiceAvailable = Boolean(health?.voiceReady) && !micBlocked;
  const isVoiceBusy =
    voiceState === "listening" || voiceState === "finalizing" || voiceState === "responding";
  const isAnyBusy = busy || isVoiceBusy;
  const usingDefaultVoiceSlot = voiceSettings.speaker === "sanchita_en_companion";
  const effectiveVoiceSettings = useMemo(
    () =>
      book.audioProfile && usingDefaultVoiceSlot
        ? buildBookSignatureVoice(book, voiceSettings.languageCode, voiceSettings.ttsModel)
        : voiceSettings,
    [book, usingDefaultVoiceSlot, voiceSettings]
  );
  const usingBookVoice = isUsingBookSignatureVoice(book, effectiveVoiceSettings);
  const bookMoodLabel = book.audioProfile ? MOOD_LABELS[book.audioProfile.mood] : undefined;

  const handleResponsePromptChange = (next: string) => {
    setResponsePrompt(next);
    writeStoredResponsePrompt(next);
  };
  const activeCustomPrompt = responsePrompt.trim() || undefined;

  const handleResetBookVoice = () => {
    const next: VoiceSettings = { ...voiceSettings, speaker: "sanchita_en_companion" };
    writeStoredVoiceSettings(next);
    setVoiceSettings(next);
  };

  const connected = useMemo(
    () =>
      (book.connections ?? [])
        .map((conn) => {
          const target = books.find((item) => item.id === conn.bookId);
          return target ? { book: target, theme: conn.theme } : null;
        })
        .filter((item): item is { book: Book; theme: string } => item !== null),
    [book, books]
  );

  useEffect(() => {
    const client = createVoiceClient(book.id, {
      onState(nextState) {
        setVoiceState(nextState);
        if (nextState === "ready") {
          setDigestSpeaking(false);
        }
      },
      onPartial(_turnId, text) {
        setPartialCaption(text);
      },
      onFinal(_turnId, text) {
        setPartialCaption("");
        if (awaitingDigestReplyRef.current || pendingVoiceModeRef.current === "digest") {
          return;
        }
        pendingVoiceUserRef.current = text;
        voiceAssembledRef.current = "";
        setVoiceStreamText("");
        if (messagesRef.current.length === 0) setThesisCollapsed(true);
      },
      onSegment(replyId, segment) {
        if (
          digestReplyIdsRef.current.has(replyId) ||
          awaitingDigestReplyRef.current ||
          pendingVoiceModeRef.current === "digest"
        ) {
          digestReplyIdsRef.current.add(replyId);
          awaitingDigestReplyRef.current = false;
          pendingVoiceModeRef.current = "debate";
          setDigestSpeaking(true);
          setSpokenDigest((previous) => (previous ? `${previous} ${segment.text}` : segment.text));
          return;
        }
        voiceAssembledRef.current = voiceAssembledRef.current
          ? `${voiceAssembledRef.current} ${segment.text}`
          : segment.text;
        setVoiceStreamText(voiceAssembledRef.current);
      },
      onComplete(replyId, interrupted, grounding, verseRefs) {
        setDigestSpeaking(false);
        if (digestReplyIdsRef.current.delete(replyId)) {
          awaitingDigestReplyRef.current = false;
          pendingVoiceModeRef.current = "debate";
          return;
        }
        if (awaitingDigestReplyRef.current) {
          // Starting a digest stops the previous reply, which still emits complete.
          if (interrupted) return;
          awaitingDigestReplyRef.current = false;
          pendingVoiceModeRef.current = "debate";
          return;
        }
        const userText = pendingVoiceUserRef.current;
        const replyText = voiceAssembledRef.current.trim();
        pendingVoiceUserRef.current = null;
        voiceAssembledRef.current = "";
        setVoiceStreamText("");
        if (userText && replyText) {
          setMessages((prev) => [
            ...prev,
            { role: "user", content: userText },
            {
              role: "assistant",
              content: replyText,
              grounding,
              ...(verseRefs?.length ? { verseRefs } : {}),
            },
          ]);
          if (!interrupted) setInterruptedSegment(undefined);
        }
      },
      onError(code, message) {
        setError(message);
        setPartialCaption("");
        setVoiceStreamText("");
        voiceAssembledRef.current = "";
        awaitingDigestReplyRef.current = false;
        pendingVoiceModeRef.current = "debate";
        setDigestSpeaking(false);
        if (code === "EMPTY_TRANSCRIPT") {
          pendingVoiceUserRef.current = null;
        }
      },
    });
    voiceClientRef.current = client;
    return () => {
      client.dispose();
      voiceClientRef.current = null;
    };
  }, [book.id]);

  useEffect(() => {
    const seed = consumeDebatePassageSeed(book.id);
    if (!seed) return;
    setPassageSeed(seed);
    const prefill = passageDraft(seed);
    setDraft((previous) => (previous.trim() ? previous : prefill));
  }, [book.id]);

  useEffect(() => {
    const abort = new AbortController();
    void getVoiceOptions(abort.signal)
      .then((catalog) => setVoiceOptions(catalog))
      .catch(() => {
        // Keep safe local fallback settings when offline.
      });
    return () => abort.abort();
  }, []);

  const handleSpeakMessage = (text: string, index: number) => {
    const key = `msg-${index}`;
    const isStopping = speech.activeKey === key || speech.busyKey === key;
    if (!isStopping) {
      const prefs = readSoundPrefs();
      audioEngine.setPrefs(prefs);
      if (prefs.ambienceEnabled && book.audioProfile?.ambience) {
        audioEngine.startAmbience(book.audioProfile.ambience);
      }
    }
    return speech.play(key, text.slice(0, 2000), effectiveVoiceSettings, {
      maxChunkChars: 2000,
      mood: book.audioProfile?.mood,
      onBeforePlay: () => stopPreviewRef.current?.(),
    });
  };

  useEffect(() => {
    audioEngine.setDucking(
      isVoiceBusy || digestSpeaking || speech.activeKey !== null || speech.busyKey !== null
    );
  }, [isVoiceBusy, digestSpeaking, speech.activeKey, speech.busyKey]);

  const speechStopRef = useRef(speech.stop);
  speechStopRef.current = speech.stop;

  useEffect(() => {
    audioEngine.setPrefs(readSoundPrefs());
    return () => {
      stopPreviewRef.current?.();
      speechStopRef.current();
      controller.current?.abort();
      digestController.current?.abort();
      recapController.current?.abort();
      audioEngine.clearScheduledCues();
      audioEngine.stopAmbience();
      audioEngine.setDucking(false);
    };
  }, []);

  useEffect(() => {
    if (messages.length || busy || voiceStreamText) {
      threadEnd.current?.scrollIntoView({ block: "end", behavior: "smooth" });
    }
  }, [messages, busy, voiceStreamText]);

  useEffect(() => {
    void draft;
    const el = textareaRef.current;
    if (!el) return;
    el.style.height = "auto";
    el.style.height = `${Math.min(el.scrollHeight, 180)}px`;
  }, [draft]);

  const handleStopRef = useRef<() => void>(() => {});
  handleStopRef.current = handleStop;

  useEffect(() => {
    const onGlobalKey = (event: KeyboardEvent) => {
      if (recapOpen || shareOpen) return;
      if (event.key === "Escape" && (busy || isVoiceBusy || digestSpeaking)) {
        handleStopRef.current();
      }
    };
    window.addEventListener("keydown", onGlobalKey);
    return () => window.removeEventListener("keydown", onGlobalKey);
  }, [busy, isVoiceBusy, digestSpeaking, recapOpen, shareOpen]);

  useEffect(() => {
    if (messages.length === 0 || isSavedCurrent) return;
    const onBeforeUnload = (event: BeforeUnloadEvent) => {
      event.preventDefault();
      event.returnValue = "";
    };
    window.addEventListener("beforeunload", onBeforeUnload);
    return () => window.removeEventListener("beforeunload", onBeforeUnload);
  }, [messages.length, isSavedCurrent]);

  useEffect(() => {
    if (!focusComposerAfterStopRef.current || isAnyBusy || isComplete) return;
    focusComposerAfterStopRef.current = false;
    textareaRef.current?.focus();
  }, [isAnyBusy, isComplete]);

  function updateUseMemory(next: boolean) {
    setUseMemory(next);
    writeStoredUseMemory(next);
  }

  function updateGroupCode(next: string) {
    setGroupCode(next);
    writeStoredGroupCode(next);
  }

  async function sendText(rawText: string) {
    const text = rawText.trim();
    if (controller.current || !text || isComplete) return;

    const next: Message[] = [
      ...messages.map(({ role, content }) => ({ role, content })),
      { role: "user", content: text },
    ];
    const active = new AbortController();
    controller.current = active;
    setBusy(true);
    setError("");
    if (messages.length === 0) setThesisCollapsed(true);

    try {
      const result = await request<DebateResponse>("/api/debate", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          bookId: book.id,
          messages: next,
          useMemory: memoryEnabled ? useMemory : false,
          ...(validGroupCode ? { groupCode: validGroupCode } : {}),
          ...(interruptedSegment ? { interruptedSegment } : {}),
          ...(activeCustomPrompt ? { customPrompt: activeCustomPrompt } : {}),
          ...(persona !== "balanced" ? { persona } : {}),
        }),
        signal: active.signal,
      });
      setMessages((previous) => [
        ...previous,
        next[next.length - 1],
        {
          ...result.message,
          sources: result.sources,
          grounding: result.grounding,
          recalledMemories: result.recalledMemories,
          groupMemories: result.groupMemories,
          verseRefs: result.verseRefs,
        },
      ]);
      setInterruptedSegment(undefined);
      setPassageSeed(null);
      setDraft("");
    } catch (err) {
      if (!active.signal.aborted) {
        setError(err instanceof Error ? err.message : "Please try again.");
      }
    } finally {
      if (controller.current === active) {
        controller.current = null;
        setBusy(false);
      }
    }
  }

  async function handleVoiceToggle() {
    const client = voiceClientRef.current;
    if (!client || !voiceAvailable || isComplete) return;
    setError("");

    if (voiceState === "listening") {
      audioEngine.playSfx("mic-end");
      client.endTurn();
      return;
    }
    if (voiceState === "responding") {
      audioEngine.playSfx("mic-end");
      const heard = client.stopReply();
      if (
        (digestSpeaking ||
          pendingVoiceModeRef.current === "digest" ||
          awaitingDigestReplyRef.current) &&
        heard
      ) {
        setInterruptedSegment(heard);
      }
      setDigestSpeaking(false);
    }

    awaitingDigestReplyRef.current = false;
    pendingVoiceModeRef.current = "debate";
    try {
      const prefs = readSoundPrefs();
      audioEngine.setPrefs(prefs);
      audioEngine.playSfx("mic-start");
      await client.startTurn({
        mode: "debate",
        useMemory: memoryEnabled ? useMemory : false,
        groupCode: validGroupCode,
        messages: messagesRef.current.map(({ role, content }) => ({ role, content })),
        interruptedSegment,
        voice: effectiveVoiceSettings,
        ...(activeCustomPrompt ? { customPrompt: activeCustomPrompt } : {}),
        ...(persona !== "balanced" ? { persona } : {}),
      });
    } catch (err) {
      const msg = err instanceof Error ? err.message : "Unable to start microphone.";
      if (/denied|permission|notallowed/i.test(msg)) {
        setMicBlocked(true);
      }
      setError(msg);
      setVoiceState("ready");
    }
  }

  async function handleBriefMe() {
    if (digestBusy) return;
    digestController.current?.abort();
    const ac = new AbortController();
    digestController.current = ac;
    setDigestBusy(true);
    setDigestError("");
    try {
      const result = await postDigest(
        {
          bookId: book.id,
          ...(validGroupCode ? { groupCode: validGroupCode } : {}),
          ...(activeCustomPrompt ? { customPrompt: activeCustomPrompt } : {}),
        },
        ac.signal
      );
      setSpokenDigest(null);
      setDigest(result);
    } catch (err) {
      if (!ac.signal.aborted) {
        setDigestError(err instanceof Error ? err.message : "Unable to generate briefing.");
      }
    } finally {
      if (digestController.current === ac) {
        digestController.current = null;
        setDigestBusy(false);
      }
    }
  }

  async function handlePlayDigest() {
    const client = voiceClientRef.current;
    if (!client || !health?.voiceReady) return;
    setDigestError("");
    setSpokenDigest(null);
    pendingVoiceModeRef.current = "digest";
    awaitingDigestReplyRef.current = true;
    try {
      const prefs = readSoundPrefs();
      audioEngine.setPrefs(prefs);
      if (prefs.ambienceEnabled && book.audioProfile?.ambience) {
        audioEngine.startAmbience(book.audioProfile.ambience);
      }
      setDigestSpeaking(true);
      await client.startDigest({
        groupCode: validGroupCode,
        useMemory: memoryEnabled ? useMemory : false,
        voice: effectiveVoiceSettings,
        ...(activeCustomPrompt ? { customPrompt: activeCustomPrompt } : {}),
      });
    } catch (err) {
      awaitingDigestReplyRef.current = false;
      pendingVoiceModeRef.current = "debate";
      setDigestSpeaking(false);
      setDigestError(err instanceof Error ? err.message : "Could not play spoken briefing.");
    }
  }

  function handlePauseAndPushBack() {
    const heard = voiceClientRef.current?.stopReply();
    const fallbackSeg = digest?.segments.at(-1);
    const seg = heard ?? fallbackSeg;
    if (seg) {
      setInterruptedSegment(seg);
    }
    setDigestSpeaking(false);
    awaitingDigestReplyRef.current = false;
    pendingVoiceModeRef.current = "debate";
    focusComposerAfterStopRef.current = true;
    setVoiceState("ready");
  }

  function handleSubmit(event: React.FormEvent) {
    event.preventDefault();
    void sendText(draft);
  }

  function handleKeyDown(event: React.KeyboardEvent<HTMLTextAreaElement>) {
    if (event.key === "Enter" && !event.shiftKey) {
      event.preventDefault();
      if (!isAnyBusy && draft.trim() && !isComplete) {
        void sendText(draft);
      }
    }
  }

  function handleStop() {
    controller.current?.abort();
    controller.current = null;
    setBusy(false);
    speech.stop();
    stopPreviewRef.current?.();
    const heard = voiceClientRef.current?.stopReply();
    if (
      (digestSpeaking ||
        pendingVoiceModeRef.current === "digest" ||
        awaitingDigestReplyRef.current) &&
      heard
    ) {
      setInterruptedSegment(heard);
    }
    setDigestSpeaking(false);
    awaitingDigestReplyRef.current = false;
    pendingVoiceModeRef.current = "debate";
    focusComposerAfterStopRef.current = false;
    setPartialCaption("");
    setVoiceState("ready");
  }

  function handleReset() {
    handleStop();
    digestController.current?.abort();
    recapController.current?.abort();
    setMessages([]);
    setDraft("");
    setError("");
    setSavedAtLength(null);
    setSaveStatus("");
    setRecapNote("");
    setAiRecap(null);
    setRecapError("");
    setRecapOpen(false);
    setThesisCollapsed(false);
    setInterruptedSegment(undefined);
    textareaRef.current?.focus();
  }

  function saveCurrent(noteOverride?: string) {
    if (messages.length === 0) return;
    const trimmedMessages = messages.map(({ role, content }) => ({ role, content }));
    const citations: JournalCitationSummary[] = [];
    messages.forEach((msg, index) => {
      if (msg.role !== "assistant") return;
      const verifiedPages = msg.grounding?.verifiedPages?.slice(0, 12);
      const verseLoci = msg.verseRefs?.map((ref) => ref.locus).filter(Boolean).slice(0, 8);
      if (msg.grounding?.status || verifiedPages?.length || verseLoci?.length) {
        citations.push({
          messageIndex: index,
          ...(msg.grounding?.status ? { status: msg.grounding.status } : {}),
          ...(verifiedPages?.length ? { verifiedPages } : {}),
          ...(verseLoci?.length ? { verseLoci } : {}),
        });
      }
    });
    const note = (noteOverride ?? recapNote).trim() || undefined;
    const entry = onSaveJournal({
      book,
      messages: trimmedMessages,
      mode: activeMode,
      recapNote: note,
      ...(citations.length > 0 ? { citations } : {}),
    });
    setSavedAtLength(messages.length);
    setSaveStatus("Saved to journal");

    if (memoryEnabled && useMemory) {
      void retainMemory(
        {
          bookId: book.id,
          bookTitle: book.title,
          thesis: book.thesis,
          messages: trimmedMessages,
          recapNote: note,
        },
        entry.id
      )
        .then((res) => {
          if (res.queued) setSaveStatus("Saved · syncing memory");
          else if (res.saved) setSaveStatus("Saved · memory updated");
        })
        .catch(() => {
          setSaveStatus("Saved locally (memory sync failed)");
        });
    }
  }

  async function handleGenerateRecap() {
    if (messages.length === 0 || recapBusy) return;
    recapController.current?.abort();
    const ac = new AbortController();
    recapController.current = ac;
    setRecapBusy(true);
    setRecapError("");
    try {
      const result = await postRecap(
        {
          bookId: book.id,
          messages: messages.map(({ role, content }) => ({ role, content })),
        },
        ac.signal
      );
      setAiRecap(result);
    } catch (err) {
      if (!ac.signal.aborted) {
        setRecapError(err instanceof Error ? err.message : "Could not generate AI recap.");
      }
    } finally {
      if (recapController.current === ac) {
        recapController.current = null;
        setRecapBusy(false);
      }
    }
  }

  async function handleCopyRecap() {
    if (!aiRecap) return;
    const md = [
      `## ${book.title} — Debate Recap`,
      `**Your position:** ${aiRecap.readerPosition}`,
      `**Strongest counterargument:** ${aiRecap.strongestCounterargument}`,
      `**Open question:** ${aiRecap.openQuestion}`,
    ].join("\n\n");
    try {
      await navigator.clipboard.writeText(md);
      setCopiedRecap(true);
      window.setTimeout(() => setCopiedRecap(false), 1800);
    } catch {
      // ignore
    }
  }

  async function handleShareSubmit(event: React.FormEvent) {
    event.preventDefault();
    const trimmedCode = groupCode.trim();
    const trimmedArg = shareArg.trim();
    const trimmedQ = shareQuestion.trim();
    setShareError("");
    setShareStatus("");

    if (trimmedCode.length < 4) {
      setShareError("Enter a group invite code (at least 4 characters).");
      return;
    }
    if (!trimmedArg || trimmedArg.length > 280) {
      setShareError("Distilled argument must be between 1 and 280 characters.");
      return;
    }
    if (trimmedQ.length > 200) {
      setShareError("Counter-question must be 200 characters or fewer.");
      return;
    }

    setShareBusy(true);
    try {
      await nominateGroupMemory({
        inviteCode: trimmedCode,
        bookId: book.id,
        distilledArgument: trimmedArg,
        ...(trimmedQ ? { counterQuestion: trimmedQ } : {}),
      });
      setShareStatus(
        "Sent to Journal → Shared ideas with your group. Approve it there to activate."
      );
      setShareArg("");
      setShareQuestion("");
    } catch (err) {
      setShareError(err instanceof Error ? err.message : "Could not share with group.");
    } finally {
      setShareBusy(false);
    }
  }

  function handleEndClick() {
    if (messages.length >= 2 && !isSavedCurrent) {
      setExitAfterRecap(true);
      setRecapOpen(true);
      return;
    }
    onEnd();
  }

  async function handleCopy(content: string, index: number) {
    try {
      await navigator.clipboard.writeText(content);
      setCopiedIndex(index);
      window.setTimeout(() => {
        setCopiedIndex((current) => (current === index ? null : current));
      }, 1800);
    } catch {
      // Clipboard API may be unavailable in restricted contexts.
    }
  }

  return (
    <main className="debate-layout">
      <DebateSidebar
        book={book}
        books={books}
        connected={connected}
        sidebarOpen={sidebarOpen}
        userTurnCount={userTurnCount}
        memoryEnabled={memoryEnabled}
        memoryPanelOpen={memoryPanelOpen}
        useMemory={useMemory}
        groupCode={groupCode}
        validGroupCode={validGroupCode}
        voiceReady={Boolean(health?.voiceReady)}
        activeMode={activeMode}
        voiceOptions={voiceOptions}
        effectiveVoiceSettings={effectiveVoiceSettings}
        isAnyBusy={isAnyBusy}
        responsePrompt={responsePrompt}
        bookMoodLabel={bookMoodLabel}
        usingBookVoice={usingBookVoice}
        stopPreviewRef={stopPreviewRef}
        onOpenContext={() => setContext(true)}
        onToggleMemoryPanel={() => setMemoryPanelOpen((prev) => !prev)}
        onUpdateUseMemory={updateUseMemory}
        onUpdateGroupCode={updateGroupCode}
        onVoiceSettingsChange={setVoiceSettings}
        onBeforePreview={() => speech.stop()}
        onResetBookVoice={handleResetBookVoice}
        onResponsePromptChange={handleResponsePromptChange}
        onSelect={onSelect}
      />

      <section className="debate-main">
        <div className="debate-topbar">
          <div className="debate-topbar-title">
            <div className="mobile-book-thumb">
              <BookCover book={book} compact />
            </div>
            <div className="debate-title-text">
              <h1>{book.title}</h1>
              <p>
                {book.author}
                {book.pageCount ? ` · ${book.pageCount} pp` : ""}
              </p>
            </div>
          </div>

          <div className="debate-topbar-actions">
            <button
              type="button"
              className="ghost btn-sm mobile-only-btn reader-sidebar-toggle"
              aria-expanded={sidebarOpen}
              aria-label="Toggle debate controls and book shelf"
              onClick={() => setSidebarOpen((prev) => !prev)}
            >
              <Info size={16} />
            </button>
            <a
              className="ghost btn-sm"
              href={`#/read/${encodeURIComponent(book.id)}`}
              title="Open this book in the Read & Narrate tab"
            >
              <BookOpen size={15} />
              <span className="hide-xs">Read</span>
            </a>
            <SoundMixer
              book={book}
              usingBookVoice={usingBookVoice}
              onResetBookVoice={handleResetBookVoice}
            />
            <button
              type="button"
              className="ghost btn-sm"
              disabled={digestBusy}
              onClick={() => void handleBriefMe()}
              title="Generate a 60-second spoken briefing on this book"
            >
              {digestBusy ? <Loader2 size={15} className="spin" /> : <Headphones size={15} />}
              <span className="hide-xs">Brief Me</span>
            </button>
            {messages.length > 0 && (
              <>
                {book.source === "sample" && memoryEnabled && (
                  <button
                    type="button"
                    className="ghost btn-sm"
                    onClick={() => {
                      setShareError("");
                      setShareStatus("");
                      const lastUser = [...messages].reverse().find((m) => m.role === "user");
                      if (lastUser && !shareArg) {
                        setShareArg(lastUser.content.slice(0, 280));
                      }
                      setShareOpen(true);
                    }}
                    title="Nominate a distilled argument for your reading group"
                  >
                    <Share2 size={15} />
                    <span className="hide-xs">Share</span>
                  </button>
                )}
                <button
                  type="button"
                  className="ghost btn-sm"
                  onClick={() => {
                    setExitAfterRecap(false);
                    setRecapOpen(true);
                  }}
                  title="Generate an AI debate recap or edit your takeaway"
                >
                  <Sparkles size={15} />
                  <span className="hide-xs">Recap</span>
                </button>
                <button
                  type="button"
                  className={`ghost btn-sm${isSavedCurrent ? " saved-btn" : ""}`}
                  onClick={() => {
                    if (!isSavedCurrent) saveCurrent();
                  }}
                  title={saveStatus || "Save conversation to your Debate Journal"}
                >
                  {isSavedCurrent ? <BookmarkCheck size={15} /> : <Bookmark size={15} />}
                  <span className="hide-xs">{isSavedCurrent ? "Saved" : "Save"}</span>
                </button>
                <button
                  type="button"
                  className="ghost btn-sm"
                  onClick={handleReset}
                  title="Start conversation over"
                >
                  <RotateCcw size={15} />
                  <span className="hide-xs">Restart</span>
                </button>
              </>
            )}
            <button type="button" className="outline btn-sm" onClick={handleEndClick}>
              End debate
            </button>
          </div>
        </div>

        <div className="debate-scroll">
          <div className="debate-inner">
            <div className={`thesis-card${thesisCollapsed ? " collapsed" : ""}`}>
              <div className="thesis-header">
                <span className="eyebrow">
                  {book.genre === "Novels"
                    ? "Theme to explore"
                    : book.source === "upload"
                      ? "Idea on the table"
                      : "Core thesis"}
                  {book.templateSource === "auto" && (
                    <span className="template-source-pill">Drafted from your PDF</span>
                  )}
                </span>
                <div className="thesis-header-actions">
                  <button
                    type="button"
                    className="text-button thesis-link"
                    onClick={() => setContext(true)}
                  >
                    Book context
                  </button>
                  {messages.length > 0 && (
                    <button
                      type="button"
                      className="icon-button thesis-toggle"
                      aria-label={thesisCollapsed ? "Expand thesis" : "Collapse thesis"}
                      aria-expanded={!thesisCollapsed}
                      onClick={() => setThesisCollapsed((prev) => !prev)}
                    >
                      {thesisCollapsed ? <ChevronDown size={16} /> : <ChevronUp size={16} />}
                    </button>
                  )}
                </div>
              </div>
              {!thesisCollapsed ? (
                <blockquote className="thesis-quote">{book.thesis}</blockquote>
              ) : (
                <p className="thesis-preview">{book.thesis}</p>
              )}
            </div>

            {saveStatus && isSavedCurrent && (
              <div className="inline-status-note" role="status">
                <BookmarkCheck size={14} /> {saveStatus}
              </div>
            )}

            <DigestCard
              digest={digest}
              spokenDigest={spokenDigest}
              digestError={digestError}
              voiceReady={Boolean(health?.voiceReady)}
              digestSpeaking={digestSpeaking}
              onPlay={() => void handlePlayDigest()}
              onPauseAndPushBack={handlePauseAndPushBack}
              onClose={() => {
                if (digestSpeaking) handlePauseAndPushBack();
                setSpokenDigest(null);
                setDigest(null);
                setDigestError("");
              }}
            />

            <div className="conversation" aria-live="polite">
              {messages.length === 0 && !voiceStreamText ? (
                <div className="conversation-empty">
                  <div className="empty-emblem">
                    <Sparkles size={22} strokeWidth={1.6} />
                  </div>
                  <h2>Where do you disagree?</h2>
                  <p>
                    Push back on the thesis with an objection, a counterexample, or a question — or
                    start with one of these prompts.
                  </p>
                  <div className="starter-grid">
                    {starterPrompts.map((prompt) => (
                      <button
                        type="button"
                        key={prompt}
                        className="starter-chip"
                        disabled={isAnyBusy}
                        onClick={() => void sendText(prompt)}
                      >
                        <span>{prompt}</span>
                        <ArrowUp size={14} className="starter-arrow" />
                      </button>
                    ))}
                  </div>
                </div>
              ) : (
                messages.map((message, index) => (
                  <MessageBubble
                    // biome-ignore lint/suspicious/noArrayIndexKey: debate messages have no stable ID
                    key={`${index}-${message.role}`}
                    message={message}
                    index={index}
                    voiceReady={Boolean(health?.voiceReady)}
                    speakerName={effectiveVoiceSettings.speaker}
                    speechActive={speech.activeKey === `msg-${index}`}
                    speechBusy={speech.busyKey === `msg-${index}`}
                    speechError={
                      speech.error?.key === `msg-${index}` ? speech.error.message : undefined
                    }
                    copied={copiedIndex === index}
                    onSpeak={(content, idx) => void handleSpeakMessage(content, idx)}
                    onCopy={(content, idx) => void handleCopy(content, idx)}
                  />
                ))
              )}

              {(busy || (voiceState === "responding" && !digestSpeaking)) && (
                <article className="message assistant thinking-message" role="status">
                  <div className="message-avatar" aria-hidden="true">
                    <BookOpen size={18} strokeWidth={1.8} />
                  </div>
                  <div className="message-content">
                    <div className="message-meta">
                      <h3>AI debate partner</h3>
                      <span className="turn-tag">
                        {voiceStreamText ? "Speaking…" : "Thinking…"}
                      </span>
                    </div>
                    <div className="thinking-bubble">
                      {voiceStreamText ? (
                        <span>{voiceStreamText}</span>
                      ) : (
                        <>
                          <span className="typing-dots" aria-hidden="true">
                            <span />
                            <span />
                            <span />
                          </span>
                          <span>Considering your argument…</span>
                        </>
                      )}
                    </div>
                  </div>
                </article>
              )}

              {isComplete && (
                <div className="session-complete-card">
                  <h3>That’s a full 12-turn debate.</h3>
                  <p>
                    Generate an AI recap or save this debate to your journal, or start a fresh
                    round.
                  </p>
                  <div className="session-complete-actions">
                    <button
                      type="button"
                      className="primary btn-sm"
                      onClick={() => {
                        setExitAfterRecap(false);
                        setRecapOpen(true);
                      }}
                    >
                      <Bookmark size={15} /> {isSavedCurrent ? "Saved to journal" : "Recap & save"}
                    </button>
                    <button type="button" className="outline btn-sm" onClick={handleReset}>
                      <RotateCcw size={15} /> Start a new debate
                    </button>
                  </div>
                </div>
              )}

              <div ref={threadEnd} />
            </div>
          </div>
        </div>

        <Composer
          textareaRef={textareaRef}
          draft={draft}
          error={error}
          passageSeed={passageSeed}
          interruptedSegment={interruptedSegment}
          voiceState={voiceState}
          partialCaption={partialCaption}
          voiceAvailable={voiceAvailable}
          micBlocked={micBlocked}
          busy={busy}
          digestSpeaking={digestSpeaking}
          isAnyBusy={isAnyBusy}
          isComplete={isComplete}
          remainingChars={remainingChars}
          activeMode={activeMode}
          persona={persona}
          onPersonaChange={setPersona}
          onDraftChange={setDraft}
          onKeyDown={handleKeyDown}
          onSubmit={handleSubmit}
          onDismissError={() => setError("")}
          onDismissPassageSeed={() => {
            if (!passageSeed) return;
            const prefix = passageDraft(passageSeed);
            setDraft((previous) =>
              previous.startsWith(prefix) ? previous.slice(prefix.length) : previous
            );
            setPassageSeed(null);
          }}
          onClearInterrupted={() => setInterruptedSegment(undefined)}
          onVoiceToggle={() => void handleVoiceToggle()}
          onStop={handleStop}
        />
      </section>

      {recapOpen && (
        <RecapModal
          bookTitle={book.title}
          userTurnCount={userTurnCount}
          memoryEnabled={memoryEnabled}
          useMemory={useMemory}
          exitAfterRecap={exitAfterRecap}
          recapBusy={recapBusy}
          recapError={recapError}
          aiRecap={aiRecap}
          copiedRecap={copiedRecap}
          recapNote={recapNote}
          recapInputRef={recapInputRef}
          onClose={() => setRecapOpen(false)}
          onGenerate={() => void handleGenerateRecap()}
          onCopy={() => void handleCopyRecap()}
          onRecapNoteChange={setRecapNote}
          onSave={() => {
            saveCurrent(recapNote);
            setRecapOpen(false);
            if (exitAfterRecap) onEnd();
          }}
          onExitWithoutSaving={() => {
            setRecapOpen(false);
            onEnd();
          }}
        />
      )}

      {shareOpen && (
        <ShareGroupModal
          bookTitle={book.title}
          groupCode={groupCode}
          shareArg={shareArg}
          shareQuestion={shareQuestion}
          shareError={shareError}
          shareStatus={shareStatus}
          shareBusy={shareBusy}
          onGroupCodeChange={updateGroupCode}
          onArgChange={setShareArg}
          onQuestionChange={setShareQuestion}
          onSubmit={handleShareSubmit}
          onClose={() => setShareOpen(false)}
        />
      )}

      {context && (
        <BookDialog
          book={book}
          books={books}
          inDebate
          onClose={() => setContext(false)}
          onDelete={book.source === "upload" ? onDeleteBook : undefined}
          onStart={(nextBook) => {
            setContext(false);
            if (nextBook.id !== book.id) onSelect(nextBook);
          }}
        />
      )}
    </main>
  );
}
