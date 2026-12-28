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
  clearStoredBookVoiceSettings,
  getBookPages,
  getReadingProgress,
  getVoiceOptions,
  postTranslate,
  readLocalProgress,
  saveReadingProgress,
  writeDebatePassageSeed,
  writeLocalProgress,
} from "../../api";
import { audioEngine } from "../../audio/audioEngine";
import {
  buildBookSignatureVoice,
  isUsingBookSignatureVoice,
  MOOD_LABELS,
  readBookVoice,
  readSoundPrefs,
} from "../../audio/soundPrefs";
import { BookCover } from "../../components/BookCover";
import { VoiceSettingsPanel, type KeyStatusState } from "../../components/VoiceSettingsPanel";
import { useSpeechPlayer } from "../../hooks/useSpeechPlayer";
import { NarrationDock } from "./NarrationDock";
import { FALLBACK_LANGUAGES, buildCuratedSections, type ViewMode } from "./sections";
import { TranslateBar } from "./TranslateBar";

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
    () =>
      !isUpload && (book.claims?.length || book.evidence?.length)
        ? buildCuratedSections(book)
        : [],
    [book, isUpload]
  );
  const isCuratedCard = !isUpload && curatedSections.length > 0;

  const [voiceSettings, setVoiceSettings] = useState<VoiceSettings>(() => readBookVoice(book));
  const [voiceOptions, setVoiceOptions] = useState<VoiceOptionsResponse | null>(null);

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
  const voiceReady = speechGatewayLive && keyStatusState !== "missing";
  const activeSection = curatedSections[sectionIndex] ?? curatedSections[0];
  const originalText = isUpload
    ? Math.min(requestedPage, Math.max(1, pageCount)) === activeReadablePage &&
      !pageLoading &&
      !pageError
      ? pageText
      : ""
    : isCuratedCard
      ? activeSection?.body ?? book.thesis
      : customExcerpt.trim() || book.thesis;

  const isSarvamTranslateLocked = translateModel === "sarvam-translate:v1" && !customPrompt.trim();
  const passageReady =
    Boolean((viewMode === "translated" ? translated?.translatedText : originalText)?.trim()) &&
    !pageLoading &&
    !translateBusy;
  const isNarrating = speech.activeKey !== null || speech.busyKey !== null;
  const usingBookVoice =
    voiceSettings.ttsModel === "bulbul:v4-flash" && isUsingBookSignatureVoice(book, voiceSettings);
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
      .catch(() => {});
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
      .catch(() => {})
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
    void pageAttempt;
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

  useEffect(() => {
    setTargetLang(voiceSettings.languageCode);
  }, [voiceSettings.languageCode]);

  const speechStopRef = useRef(speech.stop);
  speechStopRef.current = speech.stop;
  const speechClearErrorRef = useRef(speech.clearError);
  speechClearErrorRef.current = speech.clearError;

  useEffect(() => {
    void book.id;
    void requestedPage;
    void sectionIndex;
    translateAbortRef.current?.abort();
    setTranslateBusy(false);
    setTranslated(null);
    setTranslatedSourceText(null);
    setClientTruncated(false);
    setTranslateError("");
    speechStopRef.current();
    speechClearErrorRef.current();
  }, [book.id, requestedPage, sectionIndex]);

  useEffect(() => {
    audioEngine.setPrefs(readSoundPrefs());
    return () => {
      translateAbortRef.current?.abort();
      stopPreviewRef.current?.();
      speechStopRef.current();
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
      translateModel === "sarvam-translate:v1" && !customPrompt.trim() ? "formal" : translateMode;

    try {
      const result = await postTranslate(
        {
          text: source.slice(0, 4000),
          targetLanguageCode: targetLang,
          sourceLanguageCode: isSarvamTranslateLocked
            ? sourceLang === "auto"
              ? "en-IN"
              : sourceLang
            : "auto",
          model: translateModel,
          mode: effectiveMode,
          ...(customPrompt.trim() ? { customPrompt: customPrompt.trim() } : {}),
        },
        abort.signal
      );
      if (abort.signal.aborted) return;
      setTranslated(result);
      setTranslatedSourceText(source);
      setViewMode((current) => (current === "original" ? "side-by-side" : current));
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
    if (clamped === requestedPage && pageError) setPageAttempt((attempt) => attempt + 1);
    setRequestedPage(clamped);
    setPageInput(String(clamped));
  }

  const languages = voiceOptions?.languages ?? FALLBACK_LANGUAGES;
  const truncationMessage = translated?.truncated
    ? "Prompt adaptation used the first 2,500 characters of this passage."
    : clientTruncated
      ? "Only the first 4,000 characters of this passage were sent for translation."
      : "";

  return (
    <main className="debate-layout reader-layout">
      <button
        type="button"
        className="outline btn-sm reader-sidebar-toggle"
        aria-expanded={sidebarOpen}
        aria-controls="reader-sidebar"
        onClick={() => setSidebarOpen((open) => !open)}
      >
        {sidebarOpen ? "Hide reader settings" : "Reader settings and book navigation"}
      </button>
      <aside
        id="reader-sidebar"
        className={`bookshelf${sidebarOpen ? " reader-sidebar-open" : ""}`}
        aria-label="Reader sidebar"
      >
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
                {isUpload && pageCount
                  ? ` · ${passageLabel} (${activeReadablePage}/${pageCount})`
                  : ""}
                {isCuratedCard ? ` · ${activeSection?.label ?? "Section"}` : ""}
              </p>
            </div>
          </div>

          <div className="debate-topbar-actions">
            <div className="reader-view-toggle">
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
            <TranslateBar
              languages={languages}
              targetLang={targetLang}
              sourceLang={sourceLang}
              translateModel={translateModel}
              translateMode={translateMode}
              customPrompt={customPrompt}
              isSarvamTranslateLocked={isSarvamTranslateLocked}
              translateBusy={translateBusy}
              pageLoading={pageLoading}
              hasSourceText={Boolean(originalText.trim())}
              translateError={translateError}
              onTargetLangChange={setTargetLang}
              onSourceLangChange={setSourceLang}
              onModelChange={(next) => {
                setTranslateModel(next);
                if (next === "sarvam-translate:v1" && !customPrompt.trim()) {
                  setTranslateMode("formal");
                }
              }}
              onModeChange={setTranslateMode}
              onCustomPromptChange={setCustomPrompt}
              onSubmit={(event) => void handleTransform(event)}
            />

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
                          .map((para) => (
                            <p key={para}>{para}</p>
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
                        .map((para) => (
                          <p key={para}>{para}</p>
                        ))}

                      {activeSection?.notes && activeSection.notes.length > 0 && (
                        <div className="reader-notes-box">
                          {activeSection.notes.map((note) => (
                            <p key={note}>{note}</p>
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

                  {translated &&
                    translatedSourceText !== null &&
                    translatedSourceText !== originalText.trim() && (
                      <div className="reader-truncation-note" role="status">
                        <AlertTriangle size={14} aria-hidden="true" />
                        <span>
                          Passage changed since last transform. Click Transform to update this view.
                        </span>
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
                        .map((para) => (
                          <p key={para}>{para}</p>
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

        <NarrationDock
          book={book}
          voiceReady={voiceReady}
          keyStatusState={keyStatusState}
          pageLoading={pageLoading}
          translateBusy={translateBusy}
          hasOriginalText={Boolean(originalText.trim())}
          hasTranslatedText={Boolean(translated?.translatedText)}
          passageReady={passageReady}
          isNarrating={isNarrating}
          speechActiveKey={speech.activeKey}
          speechBusyKey={speech.busyKey}
          speechProgress={speech.progress}
          speechError={speech.error}
          usingBookVoice={usingBookVoice}
          onNarrate={(target) => void handleNarrate(target)}
          onResetBookVoice={handleResetBookVoice}
          onDebatePassage={handleDebatePassage}
        />
      </section>
    </main>
  );
}
