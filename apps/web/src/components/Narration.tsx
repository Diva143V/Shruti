import { useEffect, useMemo, useRef, useState } from "react";
import {
  AlertTriangle,
  ArrowLeft,
  ArrowRight,
  BookOpen,
  ChevronLeft,
  ChevronRight,
  ExternalLink,
  FileText,
  Languages,
  Loader2,
  MessageSquare,
  Sparkles,
  Square,
  Volume2,
} from "lucide-react";
import type {
  Book,
  HealthResponse,
  TranslateMode,
  TranslateModel,
  TranslateResponse,
  VoiceLanguageCode,
  VoiceOptionsResponse,
  VoiceSettings,
} from "@book-tale/shared";
import {
  getBookPages,
  getReadingProgress,
  getVoiceOptions,
  postTranslate,
  readLocalProgress,
  clearStoredBookVoiceSettings,
  saveReadingProgress,
  writeDebatePassageSeed,
  writeLocalProgress,
} from "../api";
import { audioEngine } from "../audio/audioEngine";
import {
  buildBookSignatureVoice,
  isUsingBookSignatureVoice,
  readBookVoice,
  MOOD_LABELS,
  readSoundPrefs,
} from "../audio/soundPrefs";
import { useSpeechPlayer } from "../hooks/useSpeechPlayer";
import { BookCover } from "./BookCover";
import { SoundMixer } from "./SoundMixer";
import { VoiceSettingsPanel, type KeyStatusState } from "./VoiceSettingsPanel";

type ViewMode = "original" | "side-by-side" | "translated";

interface ReaderSection {
  id: string;
  label: string;
  eyebrow: string;
  body: string;
  notes?: string[];
  refs?: Array<{ label: string; url: string; detail?: string }>;
}

const FALLBACK_LANGUAGES: Array<{ code: VoiceLanguageCode; label: string }> = [
  { code: "en-IN", label: "English (India)" },
  { code: "hi-IN", label: "Hindi" },
  { code: "bn-IN", label: "Bengali" },
  { code: "gu-IN", label: "Gujarati" },
  { code: "kn-IN", label: "Kannada" },
  { code: "ml-IN", label: "Malayalam" },
  { code: "mr-IN", label: "Marathi" },
  { code: "od-IN", label: "Odia" },
  { code: "pa-IN", label: "Punjabi" },
  { code: "ta-IN", label: "Tamil" },
  { code: "te-IN", label: "Telugu" },
];

const QUICK_PROMPTS = [
  "Simple Hinglish",
  "Explain for a student",
  "Add Pro emotion tags",
];

function buildCuratedSections(book: Book): ReaderSection[] {
  const sections: ReaderSection[] = [
    {
      id: "thesis",
      label: "Core thesis",
      eyebrow:
        book.collection === "sacred"
          ? "Central teaching"
          : book.genre === "Novels"
            ? "Theme to explore"
            : "Core thesis",
      body: book.thesis,
      notes: book.keyterms?.length
        ? [`Key terms: ${book.keyterms.join(", ")}`]
        : undefined,
    },
  ];

  const evidenceById = new Map((book.evidence ?? []).map((item) => [item.id, item]));
  const usedEvidence = new Set<string>();

  for (const [idx, claim] of (book.claims ?? []).entries()) {
    const linked = claim.evidenceIds
      .map((id) => {
        usedEvidence.add(id);
        return evidenceById.get(id);
      })
      .filter((item): item is NonNullable<typeof item> => Boolean(item));

    const bodyParts = [claim.statement];
    for (const ev of linked) {
      bodyParts.push(`${ev.section}: ${ev.paraphrase}`);
    }
    if (claim.counterPrompt) {
      bodyParts.push(`Question to wrestle with: ${claim.counterPrompt}`);
    }

    const notes = linked
      .map((ev) => (ev.limitNote ? `${ev.section}: ${ev.limitNote}` : null))
      .filter((note): note is string => Boolean(note));

    const refs = linked
      .filter((ev) => ev.url && ev.url.startsWith("https://visvarupa.pages.dev/"))
      .map((ev) => ({ label: ev.section, url: ev.url!, detail: ev.paraphrase }));

    sections.push({
      id: claim.id || `claim-${idx + 1}`,
      label: `Claim ${idx + 1}`,
      eyebrow: `Key argument ${idx + 1}`,
      body: bodyParts.join("\n\n"),
      notes: notes.length ? notes : undefined,
      refs: refs.length ? refs : undefined,
    });
  }

  for (const ev of book.evidence ?? []) {
    if (usedEvidence.has(ev.id)) continue;
    sections.push({
      id: ev.id,
      label: ev.section,
      eyebrow: "Source reference",
      body: ev.paraphrase,
      notes: ev.limitNote ? [ev.limitNote] : undefined,
      refs:
        ev.url && ev.url.startsWith("https://visvarupa.pages.dev/")
          ? [{ label: ev.section, url: ev.url, detail: ev.paraphrase }]
          : undefined,
    });
  }

  return sections;
}

export function Narration({
  book,
  books,
  health,
  onSelectRead,
  onDebate,
}: {
  book: Book;
  books: Book[];
  health?: HealthResponse;
  onSelectRead: (book: Book) => void;
  onDebate: (book: Book) => void;
}) {
  const isUpload = book.source === "upload";
  const curatedSections = useMemo(
    () => (!isUpload && (book.claims?.length || book.evidence?.length) ? buildCuratedSections(book) : []),
    [book, isUpload]
  );
  const isCuratedCard = !isUpload && curatedSections.length > 0;
  const isExcerptOnly = !isUpload && !isCuratedCard;

  // Read stored voice settings once on mount.
  const [voiceSettings, setVoiceSettings] = useState<VoiceSettings>(() => readBookVoice(book));
  const [voiceOptions, setVoiceOptions] = useState<VoiceOptionsResponse | null>(null);

  // Reader paging: resume saved progress (or detected story start) when available.
  const initialNarrationPage = useMemo(() => {
    if (!isUpload) return 1;
    const saved = readLocalProgress(book.id);
    if (saved && saved.currentPage >= 1) return saved.currentPage;
    return book.structure?.storyStartPage ?? 1;
  }, [book.id, book.structure?.storyStartPage, isUpload]);
  const [pageAttempt, setPageAttempt] = useState(0);
  const [requestedPage, setRequestedPage] = useState(initialNarrationPage);
  const [activeReadablePage, setActiveReadablePage] = useState(initialNarrationPage);
  const [activePdfPage, setActivePdfPage] = useState<number | null>(null);
  const [pageInput, setPageInput] = useState(String(initialNarrationPage));
  const [progressReady, setProgressReady] = useState(!isUpload);
  const progressTimerRef = useRef<number | undefined>(undefined);
  const [pageCount, setPageCount] = useState(book.pageCount ?? 1);
  const [pageText, setPageText] = useState("");
  const [pageLoading, setPageLoading] = useState(isUpload);
  const [pageError, setPageError] = useState("");
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [sectionIndex, setSectionIndex] = useState(0);
  const [customExcerpt, setCustomExcerpt] = useState("");

  // Translate & code-switch state
  const [viewMode, setViewMode] = useState<ViewMode>("original");
  const [sourceLang, setSourceLang] = useState<VoiceLanguageCode | "auto">("auto");
  const [targetLang, setTargetLang] = useState<VoiceLanguageCode>(voiceSettings.languageCode);
  const [translateModel, setTranslateModel] = useState<TranslateModel>("mayura:v1");
  const [translateMode, setTranslateMode] = useState<TranslateMode>("code-mixed");
  const [customPrompt, setCustomPrompt] = useState("");
  const [translated, setTranslated] = useState<TranslateResponse | null>(null);
  const [translatedSourceText, setTranslatedSourceText] = useState<string | null>(null);
  const [clientTruncated, setClientTruncated] = useState(false);
  const [translateBusy, setTranslateBusy] = useState(false);
  const [translateError, setTranslateError] = useState("");

  const translateAbortRef = useRef<AbortController | null>(null);
  const stopPreviewRef = useRef<(() => void) | null>(null);
  const speech = useSpeechPlayer();

  const activeMode: "demo" | "live" = health?.mode === "live" ? "live" : "demo";
  const [keyStatusState, setKeyStatusState] = useState<KeyStatusState>("unknown");
  const speechGatewayLive = activeMode === "live" && Boolean(health?.voiceReady);
  // Only block narration when confirmed missing; allow attempts if status check is still loading or errored.
  const voiceReady = speechGatewayLive && keyStatusState !== "missing";
  const activeSection = curatedSections[sectionIndex] ?? curatedSections[0];
  const originalText = isUpload
    ? (Math.min(requestedPage, Math.max(1, pageCount)) === activeReadablePage && !pageLoading && !pageError ? pageText : "")
    : isCuratedCard
      ? activeSection?.body ?? book.thesis
      : customExcerpt.trim() || book.thesis;

  const isSarvamTranslateLocked = translateModel === "sarvam-translate:v1" && !customPrompt.trim();
  const passageReady = Boolean((viewMode === "translated" ? translated?.translatedText : originalText)?.trim()) && !pageLoading && !translateBusy;
  const isNarrating = speech.activeKey !== null || speech.busyKey !== null;
  const usingBookVoice = voiceSettings.ttsModel === "bulbul:v4-flash" && isUsingBookSignatureVoice(book, voiceSettings);
  const bookMoodLabel = book.audioProfile ? MOOD_LABELS[book.audioProfile.mood] : undefined;

  const handleResetBookVoice = () => {
    stopPreviewRef.current?.();
    clearStoredBookVoiceSettings(book.id);
    setVoiceSettings(buildBookSignatureVoice(book));
  };

  const passageLabel = isUpload
    ? activePdfPage !== null
      ? `PDF p. ${activePdfPage}`
      : `Page ${activeReadablePage}`
    : isCuratedCard
      ? activeSection?.label ?? "Core thesis"
      : customExcerpt.trim()
        ? "Your pasted excerpt"
        : "Core theme";

  useEffect(() => {
    const abort = new AbortController();
    void getVoiceOptions(abort.signal)
      .then((catalog) => setVoiceOptions(catalog))
      .catch(() => {
        // Fallback options remain active.
      });
    return () => abort.abort();
  }, []);

  useEffect(() => {
    if (!isUpload) return;
    const abort = new AbortController();
    void getReadingProgress(book.id, abort.signal)
      .then(({ progress }) => {
        if (abort.signal.aborted || !progress) return;
        const local = readLocalProgress(book.id);
        if (!local || Date.parse(progress.updatedAt) >= Date.parse(local.updatedAt)) {
          setRequestedPage(progress.currentPage);
          writeLocalProgress(progress);
        }
      })
      .catch(() => {
        // Keep local progress when offline.
      })
      .finally(() => {
        if (!abort.signal.aborted) setProgressReady(true);
      });
    return () => {
      abort.abort();
      if (progressTimerRef.current) window.clearTimeout(progressTimerRef.current);
    };
  }, [book.id, isUpload]);

  useEffect(() => {
    if (!isUpload || !progressReady || pageLoading || pageError || pageCount < 1) return;
    const nextProgress = {
      bookId: book.id,
      currentPage: activeReadablePage,
      totalPages: pageCount,
      completed: activeReadablePage >= pageCount,
      updatedAt: new Date().toISOString(),
    };
    writeLocalProgress(nextProgress);
    if (progressTimerRef.current) window.clearTimeout(progressTimerRef.current);
    progressTimerRef.current = window.setTimeout(() => {
      void saveReadingProgress(book.id, {
        currentPage: activeReadablePage,
        totalPages: pageCount,
        completed: activeReadablePage >= pageCount,
      }).catch(() => {});
    }, 350);
  }, [book.id, isUpload, progressReady, pageLoading, pageError, activeReadablePage, pageCount]);

  useEffect(() => {
    if (!isUpload) return;
    const abort = new AbortController();
    setPageLoading(true);
    setPageError("");
    void getBookPages(book.id, requestedPage, 1, abort.signal)
      .then((data) => {
        if (abort.signal.aborted) return;
        setPageCount(data.pageCount);
        setActiveReadablePage(data.page);
        setActivePdfPage(data.pages[0]?.page ?? null);
        setPageInput(String(data.page));
        setPageText(data.pages[0]?.text ?? "");
      })
      .catch((err) => {
        if (abort.signal.aborted) return;
        setPageError(err instanceof Error ? err.message : "Could not load this page.");
        setPageText("");
        setActivePdfPage(null);
      })
      .finally(() => {
        if (!abort.signal.aborted) setPageLoading(false);
      });
    return () => abort.abort();
  }, [book.id, isUpload, requestedPage, pageAttempt]);

  // Keep targetLang in sync when the user changes Narration language in Voice settings.
  useEffect(() => {
    setTargetLang(voiceSettings.languageCode);
  }, [voiceSettings.languageCode]);

  // Clear stale translation & errors when switching page or section (not on every pasted-text keystroke).
  useEffect(() => {
    translateAbortRef.current?.abort();
    setTranslateBusy(false);
    setTranslated(null);
    setTranslatedSourceText(null);
    setClientTruncated(false);
    setTranslateError("");
    speech.stop();
    speech.clearError();
  }, [book.id, requestedPage, sectionIndex]);

  useEffect(() => {
    audioEngine.setPrefs(readSoundPrefs());
    return () => {
      translateAbortRef.current?.abort();
      stopPreviewRef.current?.();
      speech.stop();
      audioEngine.clearScheduledCues();
      audioEngine.stopAmbience();
      audioEngine.setDucking(false);
    };
  }, []);

  useEffect(() => {
    audioEngine.setDucking(isNarrating);
    if (!isNarrating) {
      audioEngine.clearScheduledCues();
    }
  }, [isNarrating]);

  function handleDebatePassage() {
    if (!passageReady) return;
    const useTranslated =
      viewMode === "translated" && Boolean(translated?.translatedText?.trim());
    const text = (useTranslated ? translated!.translatedText : originalText).trim();
    if (text) {
      writeDebatePassageSeed({
        bookId: book.id,
        label: useTranslated ? `${passageLabel} (${translated!.targetLanguageCode})` : passageLabel,
        text,
        source: useTranslated ? "translated" : "original",
      });
    }
    onDebate(book);
  }

  async function handleNarrate(target: "original" | "translated") {
    const text =
      target === "translated" ? translated?.translatedText?.trim() ?? "" : originalText.trim();
    if (!text) return;
    const isStopping = speech.activeKey === target || speech.busyKey === target;
    if (!isStopping) {
      const prefs = readSoundPrefs();
      audioEngine.setPrefs(prefs);
      if (prefs.ambienceEnabled && book.audioProfile?.ambience) {
        audioEngine.startAmbience(book.audioProfile.ambience);
      }
    } else {
      audioEngine.clearScheduledCues();
    }
    const baseVoice =
      target === "translated" && translated
        ? book.audioProfile && usingBookVoice
          ? buildBookSignatureVoice(book, translated.targetLanguageCode, voiceSettings.ttsModel)
          : { ...voiceSettings, languageCode: translated.targetLanguageCode }
        : voiceSettings;
    await speech.play(target, text, baseVoice, {
      mood: book.audioProfile?.mood,
      onBeforePlay: () => stopPreviewRef.current?.(),
      onPartStart: (part, duration) => {
        const words = part.trim().split(/\s+/).length;
        audioEngine.schedulePageCues(
          part,
          book.audioProfile?.sfxPalette,
          duration ?? (words * 60_000) / (145 * baseVoice.pace)
        );
      },
    });
  }

  async function handleTransform(event?: React.FormEvent) {
    event?.preventDefault();
    const source = originalText.trim();
    if (!source) {
      setTranslateError("There is no passage text yet to translate.");
      return;
    }

    translateAbortRef.current?.abort();
    const abort = new AbortController();
    translateAbortRef.current = abort;
    setTranslateBusy(true);
    setTranslated(null);
    setTranslatedSourceText(null);
    speech.stop();
    setTranslateError("");
    const overLimit = source.length > 4000;
    setClientTruncated(overLimit);

    const effectiveMode: TranslateMode =
      translateModel === "sarvam-translate:v1" && !customPrompt.trim()
        ? "formal"
        : translateMode;

    try {
      const result = await postTranslate(
        {
          text: source.slice(0, 4000),
          targetLanguageCode: targetLang,
          sourceLanguageCode: isSarvamTranslateLocked ? (sourceLang === "auto" ? "en-IN" : sourceLang) : "auto",
          model: translateModel,
          mode: effectiveMode,
          ...(customPrompt.trim() ? { customPrompt: customPrompt.trim() } : {}),
        },
        abort.signal
      );
      if (abort.signal.aborted) return;
      setTranslated(result);
      setTranslatedSourceText(source);
      setViewMode(current => current === "original" ? "side-by-side" : current);
    } catch (err) {
      if (abort.signal.aborted) return;
      setTranslateError(err instanceof Error ? err.message : "Unable to transform text right now.");
    } finally {
      if (translateAbortRef.current === abort) {
        translateAbortRef.current = null;
        setTranslateBusy(false);
      }
    }
  }

  function jumpToPage(raw: string) {
    const num = Number.parseInt(raw, 10);
    if (!Number.isFinite(num)) return;
    const clamped = Math.max(1, Math.min(pageCount || 1, num));
    if (clamped !== requestedPage) {
      audioEngine.playSfx("page-flip");
    }
    if (clamped === requestedPage && pageError) setPageAttempt(attempt => attempt + 1);
    setRequestedPage(clamped);
    setPageInput(String(clamped));
  }

  const languages = voiceOptions?.languages ?? FALLBACK_LANGUAGES;
  const truncationMessage =
    translated?.truncated
      ? "Prompt adaptation used the first 2,500 characters of this passage."
      : clientTruncated
        ? "Only the first 4,000 characters of this passage were sent for translation."
        : "";

  return (
    <main className="debate-layout reader-layout">
      <button type="button" className="outline btn-sm reader-sidebar-toggle" aria-expanded={sidebarOpen}
        aria-controls="reader-sidebar" onClick={() => setSidebarOpen(open => !open)}>
        {sidebarOpen ? "Hide reader settings" : "Reader settings and book navigation"}
      </button>
      <aside id="reader-sidebar" className={`bookshelf${sidebarOpen ? " reader-sidebar-open" : ""}`} aria-label="Reader sidebar">
        <div className="sidebar-current">
          <div className="sidebar-cover">
            <BookCover book={book} compact />
          </div>
          <div className="sidebar-current-info">
            <span className="pill pill-genre pill-sm">{book.genre}</span>
            <h2>{book.title}</h2>
            <p>{book.author}</p>
          </div>
          <button
            type="button"
            className="primary btn-sm btn-block"
            disabled={!passageReady}
            onClick={handleDebatePassage}
          >
            <MessageSquare size={14} /> Debate this passage <ArrowRight size={14} />
          </button>
        </div>

        {speechGatewayLive && (
          <VoiceSettingsPanel
            bookId={book.id}
            idPrefix="reader"
            onKeyStatusChange={setKeyStatusState}
            activeMode={activeMode}
            voiceOptions={voiceOptions}
            voiceSettings={voiceSettings}
            onChange={setVoiceSettings}
            languageLabel="Narration language"
            previewDisabled={isNarrating}
            onBeforePreview={() => speech.stop()}
            stopPreviewRef={stopPreviewRef}
            bookMoodLabel={bookMoodLabel}
            usingBookVoice={usingBookVoice}
            onResetBookVoice={handleResetBookVoice}
          />
        )}

        {isUpload && (
          <div className="sidebar-connected reader-jump-box">
            <span className="eyebrow shelf-eyebrow">
              <FileText size={11} /> Jump to page
            </span>
            <form
              className="reader-page-jump"
              onSubmit={(event) => {
                event.preventDefault();
                jumpToPage(pageInput);
              }}
            >
              <input
                type="number"
                min={1}
                max={pageCount || 1}
                aria-label="Readable page number"
                value={pageInput}
                onChange={(event) => setPageInput(event.target.value)}
              />
              <button type="submit" className="outline btn-sm">
                Go
              </button>
            </form>
            <small className="reader-jump-meta">
              {activePdfPage !== null ? `PDF p. ${activePdfPage} · ` : ""}
              {activeReadablePage} / {pageCount || 1} readable
            </small>
          </div>
        )}

        {isCuratedCard && (
          <div className="sidebar-connected reader-jump-box">
            <span className="eyebrow shelf-eyebrow">
              <BookOpen size={11} /> Sections
            </span>
            <div className="sidebar-connected-list">
              {curatedSections.map((sec, idx) => (
                <button
                  type="button"
                  key={sec.id}
                  className={`connected-mini-link${idx === sectionIndex ? " reader-sec-active" : ""}`}
                  aria-current={idx === sectionIndex ? "true" : undefined}
                  onClick={() => setSectionIndex(idx)}
                >
                  <strong>{sec.label}</strong>
                  <small>{sec.eyebrow}</small>
                </button>
              ))}
            </div>
          </div>
        )}

        <div className="shelf-section">
          <span className="eyebrow shelf-eyebrow">Switch book</span>
          <div className="shelf-list">
            {books.map((item) => {
              const active = item.id === book.id;
              return (
                <button
                  type="button"
                  key={item.id}
                  onClick={() => onSelectRead(item)}
                  className={`shelf-book${active ? " selected" : ""}`}
                  aria-current={active ? "true" : undefined}
                >
                  <BookCover book={item} compact />
                  <span className="shelf-book-copy">
                    <strong>{item.title}</strong>
                    <small>{item.author}</small>
                  </span>
                </button>
              );
            })}
          </div>
        </div>

        <a className="sidebar-back-link" href="#/library">
          <ArrowLeft size={15} /> Back to library
        </a>
      </aside>

      <section className="debate-main reader-main">
        <div className="debate-topbar reader-topbar">
          <div className="debate-topbar-title">
            <div className="mobile-book-thumb">
              <BookCover book={book} compact />
            </div>
            <div className="debate-title-text">
              <h1>{book.title}</h1>
              <p>
                {book.author}
                {isUpload && pageCount ? ` · ${passageLabel} (${activeReadablePage}/${pageCount})` : ""}
                {isCuratedCard ? ` · ${activeSection?.label ?? "Section"}` : ""}
              </p>
            </div>
          </div>

          <div className="debate-topbar-actions">
            <div className="reader-view-toggle" role="group" aria-label="Reading view mode">
              <button
                type="button"
                className={viewMode === "original" ? "active" : ""}
                aria-pressed={viewMode === "original"}
                onClick={() => setViewMode("original")}
              >
                Original
              </button>
              <button
                type="button"
                className={viewMode === "side-by-side" ? "active" : ""}
                aria-pressed={viewMode === "side-by-side"}
                onClick={() => setViewMode("side-by-side")}
              >
                Side-by-side
              </button>
              <button
                type="button"
                className={viewMode === "translated" ? "active" : ""}
                aria-pressed={viewMode === "translated"}
                onClick={() => setViewMode("translated")}
              >
                Translated
              </button>
            </div>
            <button
              type="button"
              className="outline btn-sm"
              disabled={!passageReady}
              onClick={handleDebatePassage}
            >
              <MessageSquare size={14} />
              <span className="hide-xs">Debate</span>
            </button>
          </div>
        </div>

        <div className="debate-scroll reader-scroll">
          <div className="reader-inner">
            <form className="translate-bar" onSubmit={(event) => void handleTransform(event)}>
              <div className="translate-bar-grid">
                <label className="translate-field">
                  <span>Target language</span>
                  <select
                    value={targetLang}
                    onChange={(event) => setTargetLang(event.target.value as VoiceLanguageCode)}
                  >
                    {languages.map((lang) => (
                      <option key={lang.code} value={lang.code}>
                        {lang.label}
                      </option>
                    ))}
                  </select>
                </label>

                <label className="translate-field">
                  <span>Model</span>
                  <select
                    value={translateModel}
                    onChange={(event) => {
                      const next = event.target.value as TranslateModel;
                      setTranslateModel(next);
                      if (next === "sarvam-translate:v1" && !customPrompt.trim()) {
                        setTranslateMode("formal");
                      }
                    }}
                  >
                    <option value="mayura:v1">Mayura v1 (code-mixed &amp; colloquial)</option>
                    <option value="sarvam-translate:v1">Sarvam Translate v1 (formal)</option>
                  </select>
                </label>

                <label className="translate-field">
                  <span>Style / mode</span>
                  <select
                    value={isSarvamTranslateLocked ? "formal" : translateMode}
                    disabled={isSarvamTranslateLocked}
                    onChange={(event) => setTranslateMode(event.target.value as TranslateMode)}
                  >
                    <option value="code-mixed">Code-mixed (e.g. Hinglish)</option>
                    <option value="modern-colloquial">Modern colloquial</option>
                    <option value="classic-colloquial">Classic colloquial</option>
                    <option value="formal">Formal</option>
                  </select>
                </label>

                <button
                  type="submit"
                  className="primary translate-submit-btn"
                  disabled={translateBusy || pageLoading || !originalText.trim()}
                >
                  {translateBusy ? (
                    <>
                      <Loader2 size={15} className="spin" /> Transforming…
                    </>
                  ) : (
                    <>
                      <Languages size={15} /> Transform
                    </>
                  )}
                </button>
              </div>

              <div className="translate-prompt-row">
                {isSarvamTranslateLocked && (
                  <label className="translate-field">
                    <span>Source language</span>
                    <select value={sourceLang === "auto" ? "en-IN" : sourceLang}
                      onChange={event => setSourceLang(event.target.value as VoiceLanguageCode)}>
                      {languages.map(lang => <option key={lang.code} value={lang.code}>{lang.label}</option>)}
                    </select>
                  </label>
                )}
                <div className="translate-prompt-input-wrap">
                  <Sparkles size={14} className="translate-prompt-icon" aria-hidden="true" />
                  <input
                    type="text"
                    maxLength={400}
                    placeholder="Optional prompt — e.g. 'Rewrite in warm Hinglish for a college student' or 'Add Bulbul Pro emotion tags'"
                    aria-label="Custom translation or narration prompt"
                    value={customPrompt}
                    onChange={(event) => setCustomPrompt(event.target.value)}
                  />
                </div>
                <div className="translate-chip-row">
                  {QUICK_PROMPTS.map((chip) => (
                    <button
                      type="button"
                      key={chip}
                      className="translate-quick-chip"
                      onClick={() => setCustomPrompt(chip)}
                    >
                      {chip}
                    </button>
                  ))}
                </div>
              </div>

              {isSarvamTranslateLocked && (
                <small className="translate-note">
                  <code>sarvam-translate:v1</code> uses formal mode only. Switch to{" "}
                  <code>mayura:v1</code> or add a custom prompt for code-mixed output.
                </small>
              )}
              {translateError && (
                <p className="digest-error" role="alert">
                  {translateError}
                </p>
              )}
            </form>

            {(isUpload || isCuratedCard) && (
              <div className="reader-pager">
                <button
                  type="button"
                  className="outline btn-sm"
                  disabled={isUpload ? activeReadablePage <= 1 || pageLoading : sectionIndex <= 0}
                  onClick={() => {
                    if (isUpload) jumpToPage(String(activeReadablePage - 1));
                    else setSectionIndex((s) => Math.max(0, s - 1));
                  }}
                >
                  <ChevronLeft size={15} /> Previous
                </button>
                <span className="reader-pager-label">
                  {isUpload
                    ? `${passageLabel} (${activeReadablePage} / ${pageCount || 1} readable)`
                    : `${activeSection?.label ?? "Section"} (${sectionIndex + 1} / ${curatedSections.length})`}
                </span>
                <button
                  type="button"
                  className="outline btn-sm"
                  disabled={
                    isUpload
                      ? activeReadablePage >= pageCount || pageLoading
                      : sectionIndex >= curatedSections.length - 1
                  }
                  onClick={() => {
                    if (isUpload) jumpToPage(String(activeReadablePage + 1));
                    else setSectionIndex((s) => Math.min(curatedSections.length - 1, s + 1));
                  }}
                >
                  Next <ChevronRight size={15} />
                </button>
              </div>
            )}

            <div className={`reader-panes view-${viewMode}`}>
              {viewMode !== "translated" && (
                <article className="reader-pane reader-pane-original">
                  <div className="reader-pane-head">
                    <span className="eyebrow">
                      {isUpload
                        ? `${passageLabel} · Extracted text`
                        : isCuratedCard
                          ? activeSection?.eyebrow ?? "Curated passage"
                          : "Book theme & your excerpt"}
                    </span>
                    {book.collection === "sacred" && (
                      <span className="pill pill-visvarupa pill-sm">Viśvarūpa</span>
                    )}
                  </div>

                  {isUpload ? (
                    pageLoading ? (
                      <div className="reader-loading" role="status">
                        <Loader2 size={18} className="spin" /> Loading page {requestedPage}…
                      </div>
                    ) : pageError ? (
                      <div className="reader-empty-translation">
                        <p className="digest-error" role="alert">
                          {pageError}
                        </p>
                        <button
                          type="button"
                          className="outline btn-sm"
                          onClick={() => setPageAttempt((n) => n + 1)}
                        >
                          Retry page
                        </button>
                      </div>
                    ) : pageText.trim() ? (
                      <div className="reader-prose">
                        {pageText
                          .split(/\n{2,}/)
                          .filter(Boolean)
                          .map((para, i) => (
                            <p key={i}>{para}</p>
                          ))}
                      </div>
                    ) : (
                      <div className="reader-empty-translation">
                        <FileText size={24} strokeWidth={1.5} />
                        <p>No readable text was extracted for this page.</p>
                      </div>
                    )
                  ) : isCuratedCard ? (
                    <div className="reader-prose">
                      {(activeSection?.body ?? book.thesis)
                        .split(/\n{2,}/)
                        .filter(Boolean)
                        .map((para, i) => (
                          <p key={i}>{para}</p>
                        ))}

                      {activeSection?.notes && activeSection.notes.length > 0 && (
                        <div className="reader-notes-box">
                          {activeSection.notes.map((note, idx) => (
                            <p key={idx}>{note}</p>
                          ))}
                        </div>
                      )}

                      {activeSection?.refs && activeSection.refs.length > 0 && (
                        <div className="verse-chip-row">
                          {activeSection.refs.map((ref) => (
                            <a
                              key={ref.url}
                              href={ref.url}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="verse-chip"
                              title={ref.detail}
                            >
                              <span>{ref.label}</span>
                              <ExternalLink size={11} aria-hidden="true" />
                            </a>
                          ))}
                        </div>
                      )}
                    </div>
                  ) : (
                    <div className="reader-excerpt-mode">
                      <blockquote className="thesis-quote">{book.thesis}</blockquote>
                      <p className="reader-copyright-note">
                        Full text of <strong>{book.title}</strong> is not bundled for copyright
                        reasons. {book.reference} Paste an excerpt from your own copy below to
                        translate, code-switch, or hear it narrated by Sarvam.
                      </p>
                      <label className="reader-excerpt-field">
                        <span>Paste your own excerpt (optional)</span>
                        <textarea
                          rows={6}
                          maxLength={4000}
                          placeholder="Paste a paragraph or dialogue from your copy of this book…"
                          value={customExcerpt}
                          onChange={(event) => setCustomExcerpt(event.target.value)}
                        />
                        <small>{customExcerpt.length} / 4000 characters</small>
                      </label>
                    </div>
                  )}
                </article>
              )}

              {viewMode !== "original" && (
                <article className="reader-pane reader-pane-translated">
                  <div className="reader-pane-head">
                    <span className="eyebrow">
                      <Languages size={12} />{" "}
                      {translated ? `Adapted · ${translated.targetLanguageCode}` : "Translated view"}
                    </span>
                    {translated && (
                      <div className="reader-meta-pills">
                        <span className="pill pill-muted pill-sm">{translated.model}</span>
                        <span className="pill pill-genre pill-sm">
                          {translated.strategy === "prompt" ? "prompt" : translated.mode}
                        </span>
                        {translated.cached && <span className="pill pill-muted pill-sm">Cached</span>}
                      </div>
                    )}
                  </div>

                  {truncationMessage && (
                    <div className="reader-truncation-note" role="status">
                      <AlertTriangle size={14} aria-hidden="true" />
                      <span>{truncationMessage}</span>
                    </div>
                  )}

                  {translated && translatedSourceText !== null && translatedSourceText !== originalText.trim() && (
                    <div className="reader-truncation-note" role="status">
                      <AlertTriangle size={14} aria-hidden="true" />
                      <span>Passage changed since last transform. Click Transform to update this view.</span>
                    </div>
                  )}

                  {translateBusy ? (
                    <div className="reader-loading" role="status">
                      <Loader2 size={18} className="spin" /> Transforming with Sarvam…
                    </div>
                  ) : translated ? (
                    <div className="reader-prose">
                      {translated.translatedText
                        .split(/\n{2,}/)
                        .filter(Boolean)
                        .map((para, i) => (
                          <p key={i}>{para}</p>
                        ))}
                    </div>
                  ) : (
                    <div className="reader-empty-translation">
                      <Languages size={24} strokeWidth={1.5} />
                      <p>
                        Choose a target language and mode above, optionally add a style prompt, and
                        click <strong>Transform</strong> to see the translated or code-switched text
                        here.
                      </p>
                    </div>
                  )}
                </article>
              )}
            </div>
          </div>
        </div>

        <div className="composer-dock narration-dock">
          <div className="narration-dock-inner">
            <div className="narration-controls">
              <button
                type="button"
                className={`primary btn-sm${speech.activeKey === "original" || speech.busyKey === "original" ? " narrating-active" : ""}`}
                disabled={!voiceReady || pageLoading || !originalText.trim()}
                title={voiceReady ? "Narrate the original passage" : "Enable live mode with a Sarvam API key to narrate"}
                onClick={() => void handleNarrate("original")}
              >
                {speech.activeKey === "original" || speech.busyKey === "original" ? (
                  <>
                    <Square size={12} fill="currentColor" /> Stop Original
                  </>
                ) : (
                  <>
                    <Volume2 size={15} /> Narrate Original
                  </>
                )}
              </button>

              <button
                type="button"
                className={`outline btn-sm${speech.activeKey === "translated" || speech.busyKey === "translated" ? " narrating-active" : ""}`}
                disabled={!voiceReady || translateBusy || !translated?.translatedText}
                title={voiceReady ? "Narrate the translated passage" : "Enable live mode with a Sarvam API key to narrate"}
                onClick={() => void handleNarrate("translated")}
              >
                {speech.activeKey === "translated" || speech.busyKey === "translated" ? (
                  <>
                    <Square size={12} fill="currentColor" /> Stop Translated
                  </>
                ) : (
                  <>
                    <Languages size={15} /> Narrate Translated
                  </>
                )}
              </button>

              {isNarrating && (
                <span className="narration-status" role="status">
                  {speech.busyKey !== null ? (
                    <>
                      <Loader2 size={13} className="spin" /> Synthesizing audio…
                    </>
                  ) : speech.progress && speech.progress.total > 1 ? (
                    `Playing part ${speech.progress.part} / ${speech.progress.total}`
                  ) : (
                    "Playing narration…"
                  )}
                </span>
              )}
              {!voiceReady && (
                <span className="reader-jump-meta">Live Sarvam key required for narration.</span>
              )}
              {voiceReady && keyStatusState === "error" && (
                <span className="reader-jump-meta">Could not verify key status; narration will check on play.</span>
              )}
            </div>

            <div className="narration-dock-right">
              <SoundMixer
                book={book}
                placement="up"
                usingBookVoice={usingBookVoice}
                onResetBookVoice={handleResetBookVoice}
              />
              <button
                type="button"
                className="ghost btn-sm"
                disabled={!passageReady}
                onClick={handleDebatePassage}
              >
                Debate this passage <ArrowRight size={14} />
              </button>
            </div>
          </div>
          {speech.error && (
            <p className="narration-error" role="alert">
              {speech.error.message}
            </p>
          )}
        </div>
      </section>
    </main>
  );
}
