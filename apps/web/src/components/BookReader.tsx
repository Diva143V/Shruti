import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  ArrowLeft,
  ArrowRight,
  BookOpen,
  CheckCircle2,
  FileText,
  Flag,
  LoaderCircle,
  RotateCcw,
  Square,
  Volume2,
} from "lucide-react";
import { chunkText, cleanTextForSpeech, type Book, type SourcePassage, type VoiceOptionsResponse, type VoiceSettings } from "@book-tale/shared";
import {
  getBookPages,
  clearStoredBookVoiceSettings,
  getReadingProgress,
  getVoiceOptions,
  readLocalProgress,
  saveReadingProgress,
  speakMessage,
  updateBookStructure,
  writeLocalProgress,
  writeStoredVoiceSettings,
} from "../api";
import { audioEngine } from "../audio/audioEngine";
import {
  buildBookSignatureVoice,
  isUsingBookSignatureVoice,
  readBookVoice,
  readSoundPrefs,
} from "../audio/soundPrefs";
import { getBookStory, type StoryPage } from "../bookStories";
import { PdfPageCanvas } from "./PdfPageCanvas";
import { SoundMixer } from "./SoundMixer";
import { VoiceSettingsPanel } from "./VoiceSettingsPanel";
import "./BookReader.css";

function playChunk(
  chunk: string,
  signal: AbortSignal,
  onStart: (durationMs?: number) => void
): Promise<void> {
  signal.throwIfAborted();
  const binary = window.atob(chunk);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) bytes[i] = binary.charCodeAt(i);
  const url = URL.createObjectURL(new Blob([bytes], { type: "audio/mpeg" }));
  const audio = new Audio(url);
  return new Promise((resolve, reject) => {
    function started() {
      audio.removeEventListener("playing", started);
      onStart(Number.isFinite(audio.duration) ? audio.duration * 1_000 : undefined);
    }
    function finish(error?: unknown) {
      signal.removeEventListener("abort", stop);
      audio.removeEventListener("playing", started);
      audio.onended = audio.onerror = null;
      URL.revokeObjectURL(url);
      if (error) reject(error);
      else resolve();
    }
    function stop() {
      audio.pause();
      finish();
    }
    signal.addEventListener("abort", stop, { once: true });
    audio.addEventListener("playing", started);
    audio.onended = () => finish();
    audio.onerror = () => finish(new Error("Unable to play audio."));
    void audio.play().catch(finish);
  });
}

function speakInBrowser(
  text: string,
  signal: AbortSignal,
  voice: VoiceSettings,
  onStart: (durationMs?: number) => void
): Promise<void> {
  signal.throwIfAborted();
  return new Promise((resolve, reject) => {
    if (!("speechSynthesis" in window) || !("SpeechSynthesisUtterance" in window)) {
      reject(new Error("Browser narration is unavailable."));
      return;
    }
    const speech = new SpeechSynthesisUtterance(text);
    speech.lang = voice.languageCode;
    speech.rate = voice.pace;
    speech.pitch = 1 + voice.pitch;
    speech.onstart = () => onStart();
    function finish(error?: unknown) {
      signal.removeEventListener("abort", stop);
      speech.onstart = speech.onend = speech.onerror = null;
      if (error) reject(error);
      else resolve();
    }
    function stop() {
      finish();
      window.speechSynthesis.cancel();
    }
    signal.addEventListener("abort", stop, { once: true });
    speech.onend = () => finish();
    speech.onerror = () => finish(new Error("Unable to play browser narration."));
    window.speechSynthesis.speak(speech);
  });
}

function startPageSound(text: string, book: Book, pace: number) {
  return (durationMs?: number) => {
    const words = text.trim().split(/\s+/).length;
    const estimate = (words * 60_000) / (145 * pace);
    audioEngine.schedulePageCues(text, book.audioProfile?.sfxPalette, durationMs ?? estimate);
  };
}

function UploadedPdfReader({
  book,
  live,
  onDebate,
  onBookUpdated,
}: {
  book: Book;
  live: boolean;
  onDebate: () => void;
  onBookUpdated?: (next: Book) => void;
}) {
  const structure = book.structure;
  const storyStart = structure?.storyStartPage ?? 1;
  const initialLocal = useMemo(() => readLocalProgress(book.id), [book.id]);
  const [totalPages, setTotalPages] = useState(Math.max(1, book.pageCount ?? 1));
  const [currentPage, setCurrentPage] = useState(() =>
    initialLocal?.currentPage ? Math.max(1, initialLocal.currentPage) : storyStart
  );
  const [resumedFrom, setResumedFrom] = useState<number | null>(() =>
    initialLocal && initialLocal.currentPage > storyStart ? initialLocal.currentPage : null
  );
  const [progressReady, setProgressReady] = useState(false);
  const [pageInput, setPageInput] = useState(() => String(currentPage));
  const [viewMode, setViewMode] = useState<"pdf" | "text">(() =>
    book.hasPdfBinary === false ? "text" : "pdf"
  );
  const [pdfNotice, setPdfNotice] = useState("");
  const [pageData, setPageData] = useState<SourcePassage | null>(null);
  const [readableCount, setReadableCount] = useState(0);
  const [loadError, setLoadError] = useState("");
  const [attempt, setAttempt] = useState(0);
  const [pageLoading, setPageLoading] = useState(true);
  const [savingStart, setSavingStart] = useState(false);
  const [completed, setCompleted] = useState(() => Boolean(initialLocal?.completed));

  const [audioState, setAudioState] = useState<"idle" | "loading" | "playing">("idle");
  const [audioError, setAudioError] = useState("");
  const [fallbackNotice, setFallbackNotice] = useState("");
  const [, setVoiceRev] = useState(0);
  const narration = useRef<AbortController | null>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  const saveTimerRef = useRef<number | undefined>(undefined);

  const storyEnd = structure?.storyEndPage ?? totalPages;
  const isAtStoryEnd = currentPage >= storyEnd;
  const isAtBookEnd = currentPage >= totalPages;
  const isInFrontMatter = currentPage < storyStart;
  const storySpan = Math.max(1, storyEnd - storyStart + 1);
  const progressPct = isInFrontMatter
    ? 0
    : Math.min(100, Math.round(((Math.min(currentPage, storyEnd) - storyStart + 1) / storySpan) * 100));

  useEffect(() => {
    heading.current?.focus();
    audioEngine.setPrefs(readSoundPrefs());
  }, []);

  useEffect(() => {
    return () => {
      narration.current?.abort();
      audioEngine.stopAmbience();
      audioEngine.setDucking(false);
      if (saveTimerRef.current) window.clearTimeout(saveTimerRef.current);
    };
  }, []);

  // Load synced progress from Supabase on mount.
  useEffect(() => {
    const abort = new AbortController();
    void getReadingProgress(book.id, abort.signal)
      .then(({ progress }) => {
        if (abort.signal.aborted) return;
        if (progress && progress.currentPage >= 1) {
          const localTime = initialLocal ? Date.parse(initialLocal.updatedAt) : 0;
          const remoteTime = Date.parse(progress.updatedAt);
          if (!initialLocal || remoteTime >= localTime) {
            setCurrentPage(progress.currentPage);
            setPageInput(String(progress.currentPage));
            setCompleted(progress.completed);
            writeLocalProgress(progress);
            if (progress.currentPage > storyStart) {
              setResumedFrom(progress.currentPage);
            }
          }
        }
      })
      .catch(() => {
        // Keep local progress when offline.
      })
      .finally(() => {
        if (!abort.signal.aborted) setProgressReady(true);
      });
    return () => abort.abort();
  }, [book.id, storyStart, initialLocal]);

  // Load exact extracted text for the active PDF page (used for Clean Text & narration).
  useEffect(() => {
    const abort = new AbortController();
    setPageLoading(true);
    setLoadError("");
    void getBookPages(book.id, currentPage, 1, abort.signal, { byPdfPage: true })
      .then((res) => {
        if (abort.signal.aborted) return;
        setReadableCount(res.pageCount);
        const exact = res.pages[0] ?? null;
        setPageData(exact);
        if (!book.pageCount && res.pageCount > totalPages) {
          setTotalPages(res.pageCount);
        }
      })
      .catch(() => {
        if (!abort.signal.aborted) setLoadError("Couldn't load the text for this page.");
      })
      .finally(() => {
        if (!abort.signal.aborted) setPageLoading(false);
      });
    return () => abort.abort();
  }, [book.id, currentPage, attempt, book.pageCount, totalPages]);

  // Persist reading progress (instant localStorage + debounced Supabase sync).
  useEffect(() => {
    if (!progressReady) return;
    const isDone = completed || currentPage >= storyEnd;
    const nextProgress = {
      bookId: book.id,
      currentPage,
      totalPages,
      completed: isDone,
      updatedAt: new Date().toISOString(),
    };
    writeLocalProgress(nextProgress);
    if (isDone && !completed) setCompleted(true);

    if (saveTimerRef.current) window.clearTimeout(saveTimerRef.current);
    saveTimerRef.current = window.setTimeout(() => {
      void saveReadingProgress(book.id, {
        currentPage,
        totalPages,
        completed: isDone,
      }).catch(() => {
        // Keep local progress safely if offline.
      });
    }, 350);
  }, [book.id, currentPage, totalPages, storyEnd, completed, progressReady]);

  const stopNarration = useCallback(() => {
    narration.current?.abort();
    narration.current = null;
    audioEngine.clearScheduledCues();
    audioEngine.setDucking(false);
    setAudioState("idle");
  }, []);

  const goToPage = useCallback(
    (target: number) => {
      const clamped = Math.max(1, Math.min(target, totalPages));
      stopNarration();
      audioEngine.playSfx("page-flip");
      setAudioError("");
      setFallbackNotice("");
      setCurrentPage(clamped);
      setPageInput(String(clamped));
      if (clamped >= storyEnd) {
        setCompleted(true);
        audioEngine.playSfx("chime-complete");
      }
    },
    [totalPages, storyEnd, stopNarration]
  );

  const handleNumPages = useCallback((numPages: number) => {
    setTotalPages(numPages);
    setCurrentPage((prev) => Math.min(prev, numPages));
  }, []);

  const handlePdfError = useCallback((message: string) => {
    setPdfNotice(message);
    setViewMode("text");
  }, []);

  async function handleSetStartHere() {
    if (savingStart) return;
    setSavingStart(true);
    try {
      const updated = await updateBookStructure(book.id, {
        storyStartPage: currentPage,
        storyEndPage: Math.max(currentPage, structure?.storyEndPage ?? totalPages),
      });
      onBookUpdated?.(updated);
      setResumedFrom(null);
    } catch {
      setAudioError("Could not update the story start page right now.");
    } finally {
      setSavingStart(false);
    }
  }

  async function listenCurrentPage() {
    if (narration.current) {
      stopNarration();
      return;
    }
    const text = pageData?.text.trim() ?? "";
    if (!text) {
      setAudioError("No readable text found on this page to narrate.");
      return;
    }

    const controller = new AbortController();
    narration.current = controller;
    const { signal } = controller;
    setAudioError("");
    setFallbackNotice("");

    try {
      const prefs = readSoundPrefs();
      audioEngine.setPrefs(prefs);
      if (prefs.ambienceEnabled && book.audioProfile?.ambience) {
        audioEngine.startAmbience(book.audioProfile.ambience);
      }
      audioEngine.setDucking(true);
      const voice = readBookVoice(book);
      const speechText = cleanTextForSpeech(text) || text;
      const parts = chunkText(speechText, 1800);
      for (const part of parts) {
        signal.throwIfAborted();
        audioEngine.clearScheduledCues();
        const startSound = startPageSound(part, book, voice.pace);
        let chunks: string[] = [];
        if (live) {
          setAudioState("loading");
          try {
            ({ chunks } = await speakMessage(part, voice, signal, book.audioProfile?.mood));
          } catch (err) {
            signal.throwIfAborted();
            const detail =
              err instanceof Error && err.message ? err.message : "Sarvam voice unavailable";
            setFallbackNotice(`${detail} — using browser narration instead.`);
          }
          signal.throwIfAborted();
        }
        setAudioState("playing");
        if (chunks.length) {
          setFallbackNotice("");
          for (const [i, chunk] of chunks.entries()) {
            await playChunk(chunk, signal, duration => {
              if (i === 0) startSound(chunks.length === 1 ? duration : undefined);
            });
            signal.throwIfAborted();
          }
        } else {
          if (!live) {
            setFallbackNotice(
              "Using browser narration (enable live mode with a Sarvam key for Sarvam voices)."
            );
          } else {
            setFallbackNotice(
              (prev) =>
                prev || "Sarvam voice returned empty audio — using browser narration instead."
            );
          }
          await speakInBrowser(part, signal, voice, startSound);
          signal.throwIfAborted();
        }
      }
    } catch {
      if (!signal.aborted) {
        setFallbackNotice("");
        setAudioError("Narration is unavailable. You can still read this page.");
      }
    } finally {
      if (narration.current === controller) {
        narration.current = null;
        audioEngine.clearScheduledCues();
        audioEngine.setDucking(false);
        setAudioState("idle");
      }
    }
  }

  return (
    <main
      className="story-reader"
      onKeyDown={(event) => {
        if (
          event.altKey ||
          event.ctrlKey ||
          event.metaKey ||
          event.shiftKey ||
          (event.target instanceof HTMLElement &&
            ["INPUT", "TEXTAREA", "SELECT"].includes(event.target.tagName))
        ) {
          return;
        }
        if (event.key === "ArrowRight") {
          event.preventDefault();
          goToPage(currentPage + 1);
        } else if (event.key === "ArrowLeft") {
          event.preventDefault();
          goToPage(currentPage - 1);
        }
      }}
    >
      <a className="story-back" href="#/library">
        <ArrowLeft size={17} /> Back to library
      </a>
      <header className="story-heading">
        <h1 ref={heading} tabIndex={-1}>
          {book.title}
        </h1>
        <p className="story-author">{book.author}</p>
        <p className="story-source">
          Full uploaded PDF ({totalPages} pages)
          {resumedFrom ? (
            <>
              {" · "}
              <span className="reader-resume-pill">Resumed at page {resumedFrom}</span>
            </>
          ) : null}
        </p>
        <a className="story-back" href={`#/read/${encodeURIComponent(book.id)}`}>
          Open translation &amp; narration tools <ArrowRight size={15} />
        </a>
      </header>

      <div className="reader-toolbar">
        <div className="reader-view-toggle" role="tablist" aria-label="Reading view mode">
          <button
            type="button"
            role="tab"
            aria-selected={viewMode === "pdf"}
            className={viewMode === "pdf" ? "active" : ""}
            disabled={Boolean(pdfNotice) || book.hasPdfBinary === false}
            onClick={() => setViewMode("pdf")}
          >
            <BookOpen size={13} style={{ verticalAlign: "-2px", marginRight: 4 }} />
            Original PDF
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={viewMode === "text"}
            className={viewMode === "text" ? "active" : ""}
            onClick={() => setViewMode("text")}
          >
            <FileText size={13} style={{ verticalAlign: "-2px", marginRight: 4 }} />
            Clean text
          </button>
        </div>

        <form
          className="reader-jump-form"
          onSubmit={(event) => {
            event.preventDefault();
            const parsed = Number.parseInt(pageInput, 10);
            if (Number.isFinite(parsed)) goToPage(parsed);
          }}
        >
          <SoundMixer
            book={book}
            usingBookVoice={isUsingBookSignatureVoice(book, readBookVoice(book))}
            onResetBookVoice={() => {
              clearStoredBookVoiceSettings(book.id);
              setVoiceRev((v) => v + 1);
            }}
          />
          <label htmlFor="reader-jump-input">Page</label>
          <input
            id="reader-jump-input"
            type="number"
            min={1}
            max={totalPages}
            value={pageInput}
            onChange={(event) => setPageInput(event.target.value)}
          />
          <span>/ {totalPages}</span>
          <button type="submit" className="reader-link-btn">
            Go
          </button>
        </form>
      </div>

      {structure && (
        <div className="reader-structure-bar" role="status">
          <span>
            {isInFrontMatter
              ? `Viewing front matter (page ${currentPage}). Story starts on page ${storyStart}.`
              : structure.frontMatterPages.length > 0
                ? `${structure.reason}`
                : `Story pages ${storyStart}–${storyEnd} of ${totalPages}.`}
          </span>
          <div className="reader-structure-actions">
            {isInFrontMatter ? (
              <button
                type="button"
                className="reader-link-btn"
                onClick={() => goToPage(storyStart)}
              >
                Jump to story (p. {storyStart})
              </button>
            ) : (
              structure.frontMatterPages.length > 0 && (
                <button type="button" className="reader-link-btn" onClick={() => goToPage(1)}>
                  View front matter
                </button>
              )
            )}
            {currentPage !== storyStart && (
              <button
                type="button"
                className="reader-link-btn"
                disabled={savingStart}
                onClick={() => void handleSetStartHere()}
                title="Remember this page as the start of the story"
              >
                <Flag size={11} style={{ verticalAlign: "-1px", marginRight: 4 }} />
                {savingStart ? "Saving…" : "Start story here"}
              </button>
            )}
          </div>
        </div>
      )}

      {pdfNotice && (
        <p className="story-count" role="status">
          {pdfNotice}
        </p>
      )}

      <div className="story-book">
        {viewMode === "pdf" ? (
          <div className="story-sheet pdf-sheet">
            <PdfPageCanvas
              bookId={book.id}
              pageNumber={currentPage}
              onNumPages={handleNumPages}
              onError={handlePdfError}
            />
          </div>
        ) : (
          <article className="story-sheet" aria-live="polite" aria-atomic="true">
            <h2>{pageData ? `Page ${pageData.page}` : `Page ${currentPage}`}</h2>
            {pageLoading ? (
              <p role="status" style={{ textAlign: "center" }}>
                Loading page {currentPage}…
              </p>
            ) : loadError ? (
              <div className="story-empty">
                <p role="alert">{loadError}</p>
                <button
                  type="button"
                  className="outline"
                  onClick={() => setAttempt((prev) => prev + 1)}
                >
                  Try again
                </button>
              </div>
            ) : pageData?.text.trim() ? (
              <div className="story-paragraphs">
                {pageData.text
                  .replace(/\r\n/g, "\n")
                  .split(/\n{2,}/)
                  .map((block, idx) => (
                    <p key={idx}>{block.trim()}</p>
                  ))}
              </div>
            ) : (
              <p style={{ textAlign: "center", color: "var(--muted)" }}>
                No selectable text on this page. Switch to Original PDF to inspect it visually.
              </p>
            )}
          </article>
        )}
      </div>

      <div className="reader-progress-track" aria-hidden="true">
        <div className="reader-progress-fill" style={{ width: `${progressPct}%` }} />
      </div>

      <div className="story-controls" aria-label="Reading controls">
        <button
          type="button"
          className="outline story-prev"
          disabled={currentPage <= 1}
          onClick={() => goToPage(currentPage - 1)}
        >
          <ArrowLeft size={17} /> Previous
        </button>
        <button
          type="button"
          className="primary story-listen"
          disabled={pageLoading && audioState === "idle"}
          onClick={() => void listenCurrentPage()}
        >
          {audioState === "loading" ? (
            <LoaderCircle size={17} className="story-loading-icon" />
          ) : audioState === "playing" ? (
            <Square size={15} />
          ) : (
            <Volume2 size={17} />
          )}
          {audioState === "loading"
            ? "Cancel loading"
            : audioState === "playing"
              ? "Stop narration"
              : "Listen"}
        </button>
        {isAtBookEnd ? (
          <button
            type="button"
            className="primary story-next"
            onClick={() => {
              stopNarration();
              onDebate();
            }}
          >
            Start debate <ArrowRight size={17} />
          </button>
        ) : (
          <button
            type="button"
            className="outline story-next"
            onClick={() => goToPage(currentPage + 1)}
          >
            Next page <ArrowRight size={17} />
          </button>
        )}
        <p className="story-count" aria-live="polite">
          Page {currentPage} of {totalPages}
          {!isInFrontMatter ? ` · ${progressPct}% of story` : " · Front matter"}
          {readableCount > 0 && readableCount < totalPages
            ? ` · ${readableCount} text pages`
            : ""}
        </p>
      </div>

      {(isAtStoryEnd || isAtBookEnd) && (
        <section className="reader-complete-card" aria-label="Finished reading">
          <div>
            <h3>
              <CheckCircle2 size={20} style={{ verticalAlign: "-4px", marginRight: 6 }} />
              {isAtBookEnd ? "You finished the whole book!" : "You reached the end of the story!"}
            </h3>
            <p>
              {isAtBookEnd
                ? `Completed all ${totalPages} pages of ${book.title}.`
                : `Story complete at page ${storyEnd}. ${totalPages - storyEnd} back-matter ${totalPages - storyEnd === 1 ? "page remains" : "pages remain"}.`}
            </p>
          </div>
          <div className="reader-complete-actions">
            <button
              type="button"
              className="primary btn-sm"
              onClick={() => {
                stopNarration();
                onDebate();
              }}
            >
              Start debate <ArrowRight size={15} />
            </button>
            <button
              type="button"
              className="outline btn-sm"
              onClick={() => goToPage(storyStart)}
            >
              <RotateCcw size={14} /> Restart from story
            </button>
            {!isAtBookEnd && (
              <button
                type="button"
                className="ghost btn-sm"
                onClick={() => goToPage(storyEnd + 1)}
              >
                View back matter
              </button>
            )}
          </div>
        </section>
      )}

      {fallbackNotice && (
        <p className="story-count" role="status">
          {fallbackNotice}
        </p>
      )}
      {audioError && (
        <p className="story-feedback" role="alert">
          {audioError}
        </p>
      )}
    </main>
  );
}

function CuratedStoryReader({
  book,
  live,
  onDebate,
}: {
  book: Book;
  live: boolean;
  onDebate: () => void;
}) {
  const story = useMemo(() => getBookStory(book.id), [book.id]);
  const totalPages = story?.length ?? 0;
  const [index, setIndex] = useState(() => {
    const saved = readLocalProgress(book.id);
    return Math.min((saved?.currentPage ?? 1) - 1, Math.max(0, totalPages - 1));
  });
  const [progressReady, setProgressReady] = useState(false);
  const [turn, setTurn] = useState<{
    page: StoryPage;
    isLast: boolean;
    direction: "next" | "previous";
  }>();
  const [audioState, setAudioState] = useState<"idle" | "loading" | "playing">("idle");
  const [audioError, setAudioError] = useState("");
  const [fallbackNotice, setFallbackNotice] = useState("");
  const [savedVoice, setSavedVoice] = useState(() => readBookVoice(book));
  const [voiceOptions, setVoiceOptions] = useState<VoiceOptionsResponse | null>(null);
  const stopPreviewRef = useRef<(() => void) | null>(null);
  // The original companion text is English. Translations use their own language settings.
  const voice: VoiceSettings = { ...savedVoice, languageCode: "en-IN" };
  const usingBookVoice = voice.ttsModel === "bulbul:v4-flash" && isUsingBookSignatureVoice(book, voice);
  const voiceLabel = voiceOptions?.models.find(model => model.id === voice.ttsModel)?.speakers
    .find(speaker => speaker.id === voice.speaker)?.label ?? voice.speaker;

  useEffect(() => {
    if (!totalPages) return;
    const controller = new AbortController();
    void getReadingProgress(book.id, controller.signal)
      .then(({ progress }) => {
        if (controller.signal.aborted || !progress) return;
        const local = readLocalProgress(book.id);
        if (!local || Date.parse(progress.updatedAt) >= Date.parse(local.updatedAt)) {
          setIndex(Math.max(0, Math.min(progress.currentPage, totalPages) - 1));
        }
      })
      .catch(() => {})
      .finally(() => {
        if (!controller.signal.aborted) setProgressReady(true);
      });
    return () => controller.abort();
  }, [book.id, totalPages]);

  useEffect(() => {
    if (!progressReady || !totalPages) return;
    const progress = { currentPage: index + 1, totalPages, completed: index + 1 === totalPages };
    writeLocalProgress({ ...progress, bookId: book.id, updatedAt: new Date().toISOString() });
    const timer = window.setTimeout(() => {
      void saveReadingProgress(book.id, progress).catch(() => {});
    }, 350);
    return () => window.clearTimeout(timer);
  }, [book.id, index, progressReady, totalPages]);

  useEffect(() => {
    const controller = new AbortController();
    void getVoiceOptions(controller.signal).then(setVoiceOptions).catch(() => {});
    return () => controller.abort();
  }, []);

  function resetVoice() {
    stopPreviewRef.current?.();
    if (narration.current) stopNarration();
    clearStoredBookVoiceSettings(book.id);
    setSavedVoice(buildBookSignatureVoice(book));
  }
  const narration = useRef<AbortController | null>(null);
  const heading = useRef<HTMLHeadingElement>(null);

  useEffect(() => {
    heading.current?.focus();
    audioEngine.setPrefs(readSoundPrefs());
  }, []);
  useEffect(() => {
    return () => {
      narration.current?.abort();
      audioEngine.clearScheduledCues();
      audioEngine.stopAmbience();
      audioEngine.setDucking(false);
    };
  }, []);

  const page = story?.[index];
  const last = Boolean(story?.length && index === story.length - 1);

  function stopNarration() {
    narration.current?.abort();
    narration.current = null;
    audioEngine.clearScheduledCues();
    audioEngine.setDucking(false);
    setAudioState("idle");
  }

  function changePage(delta: number) {
    if (!progressReady || !story?.length) return;
    const next = Math.max(0, Math.min(story.length - 1, index + delta));
    if (next === index) return;
    stopNarration();
    audioEngine.playSfx("page-flip");
    setAudioError("");
    setFallbackNotice("");
    setTurn({ page: story[index], isLast: last, direction: delta > 0 ? "next" : "previous" });
    setIndex(next);
    if (next === story.length - 1) {
      audioEngine.playSfx("chime-complete");
    }
  }

  async function listen() {
    if (!progressReady || !page || !story) return;
    if (narration.current) {
      stopNarration();
      return;
    }
    stopPreviewRef.current?.();
    const controller = new AbortController();
    narration.current = controller;
    const { signal } = controller;
    setAudioError("");
    setFallbackNotice("");
    try {
      const prefs = readSoundPrefs();
      audioEngine.setPrefs(prefs);
      if (prefs.ambienceEnabled && book.audioProfile?.ambience) {
        audioEngine.startAmbience(book.audioProfile.ambience);
      }
      audioEngine.setDucking(true);
      for (let current = index; current < story.length; current++) {
        const reading = story[current];
        const isCurrentLast = current === story.length - 1;
        const prose = reading.paragraphs.join("\n\n");
        const text = `${reading.title}. ${prose}`;
        audioEngine.clearScheduledCues();
        const startSound = startPageSound(prose, book, voice.pace);
        let chunks: string[] = [];
        if (live) {
          setAudioState("loading");
          try {
            ({ chunks } = await speakMessage(text, voice, signal, book.audioProfile?.mood));
          } catch (err) {
            signal.throwIfAborted();
            const detail =
              err instanceof Error && err.message ? err.message : "Sarvam voice unavailable";
            setFallbackNotice(`${detail} — using browser narration instead.`);
          }
          signal.throwIfAborted();
        }
        setAudioState("playing");
        if (chunks.length) {
          setFallbackNotice("");
          for (const [i, chunk] of chunks.entries()) {
            await playChunk(chunk, signal, duration => {
              if (i === 0) startSound(chunks.length === 1 ? duration : undefined);
            });
            signal.throwIfAborted();
          }
        } else {
          if (!live) {
            setFallbackNotice(
              "Using browser narration (enable live mode with a Sarvam key for Sarvam voices)."
            );
          } else {
            setFallbackNotice(
              (prev) =>
                prev || "Sarvam voice returned empty audio — using browser narration instead."
            );
          }
          await speakInBrowser(text, signal, voice, startSound);
          signal.throwIfAborted();
        }
        if (current + 1 < story.length) {
          audioEngine.playSfx("page-flip");
          setTurn({ page: reading, isLast: isCurrentLast, direction: "next" });
          setIndex(current + 1);
        } else {
          audioEngine.playSfx("chime-complete");
        }
      }
    } catch {
      if (!signal.aborted) {
        setFallbackNotice("");
        setAudioError("Narration is unavailable. You can still read this page.");
      }
    } finally {
      if (narration.current === controller) {
        narration.current = null;
        audioEngine.clearScheduledCues();
        audioEngine.setDucking(false);
        setAudioState("idle");
      }
    }
  }

  return (
    <main
      className="story-reader"
      onKeyDown={(event) => {
        if (
          event.altKey || event.ctrlKey || event.metaKey || event.shiftKey ||
          (event.target instanceof HTMLElement && event.target.closest("input, textarea, select"))
        ) return;
        if (event.key === "ArrowRight" || event.key === "ArrowLeft") {
          event.preventDefault();
          changePage(event.key === "ArrowRight" ? 1 : -1);
        }
      }}
    >
      <a className="story-back" href="#/library">
        <ArrowLeft size={17} /> Back to library
      </a>
      <header className="story-heading">
        <h1 ref={heading} tabIndex={-1}>
          {book.title}
        </h1>
        <p className="story-author">{book.author}</p>
        <p className="story-source">An original companion story inspired by the book’s themes</p>
        <a className="story-back" href={`#/read/${encodeURIComponent(book.id)}`}>
          Open reading and translation tools <ArrowRight size={15} />
        </a>
      </header>
      {page ? (
        <>
          <div className="story-sound-bar">
            <SoundMixer
              book={book}
              usingBookVoice={usingBookVoice}
            />
            <div className="story-narrator">
              <p>{live
                ? `Sarvam · ${(usingBookVoice && book.audioProfile?.narratorLabel) || voiceLabel}`
                : "Browser narration · Sarvam live mode is off"}</p>
              <VoiceSettingsPanel
                bookId={book.id}
                idPrefix="story-narrator"
                activeMode={live ? "live" : "demo"}
                voiceOptions={voiceOptions}
                voiceSettings={voice}
                onChange={next => {
                  if (narration.current) stopNarration();
                  // Preserve any non-English language saved for this book in Read & Narrate.
                  const merged = { ...next, languageCode: savedVoice.languageCode };
                  writeStoredVoiceSettings(merged, book.id);
                  setSavedVoice(merged);
                }}
                showLanguage={false}
                previewDisabled={!live || audioState !== "idle"}
                stopPreviewRef={stopPreviewRef}
                usingBookVoice={usingBookVoice}
                onResetBookVoice={resetVoice}
              />
            </div>
          </div>
          <div className="story-book">
            <article className="story-sheet" aria-live="polite" aria-atomic="true">
              <h2>{page.title}</h2>
              <div className="story-paragraphs">
                {page.paragraphs.map((paragraph) => <p key={paragraph}>{paragraph}</p>)}
              </div>
              {last && (
                <p className="story-thesis">
                  <strong>For the debate</strong> {book.thesis}
                </p>
              )}
            </article>
            {turn && (
              <div
                className={`story-sheet story-turn story-turn-${turn.direction}`}
                key={index}
                aria-hidden="true"
                onAnimationEnd={() => setTurn(undefined)}
              >
                <h2>{turn.page.title}</h2>
                <div className="story-paragraphs">
                  {turn.page.paragraphs.map((paragraph) => <p key={paragraph}>{paragraph}</p>)}
                </div>
                {turn.isLast && (
                  <p className="story-thesis">
                    <strong>For the debate</strong> {book.thesis}
                  </p>
                )}
              </div>
            )}
          </div>
          <div className="story-controls" aria-label="Reading controls">
            <button
              type="button"
              className="outline story-prev"
              disabled={!progressReady || index === 0}
              onClick={() => changePage(-1)}
            >
              <ArrowLeft size={17} /> Previous
            </button>
            <button type="button" className="primary story-listen" disabled={!progressReady} onClick={() => void listen()}>
              {audioState === "loading" ? (
                <LoaderCircle size={17} className="story-loading-icon" />
              ) : audioState === "playing" ? (
                <Square size={15} />
              ) : (
                <Volume2 size={17} />
              )}
              {audioState === "loading"
                ? "Cancel loading"
                : audioState === "playing"
                  ? "Stop narration"
                  : "Listen"}
            </button>
            {last ? (
              <button
                type="button"
                className="primary story-next"
                onClick={() => {
                  stopNarration();
                  onDebate();
                }}
              >
                Start debate <ArrowRight size={17} />
              </button>
            ) : (
              <button type="button" className="outline story-next" disabled={!progressReady} onClick={() => changePage(1)}>
                Next page <ArrowRight size={17} />
              </button>
            )}
            <p className="story-count" aria-live="polite">
              Page {index + 1} of {story?.length}
            </p>
          </div>
          {fallbackNotice && (
            <p className="story-count" role="status">
              {fallbackNotice}
            </p>
          )}
          {audioError && (
            <p className="story-feedback" role="alert">
              {audioError}
            </p>
          )}
        </>
      ) : (
        <section className="story-book">
          <div className="story-sheet story-empty">
            <p>A companion story is unavailable for this title.</p>
            <p>{book.thesis}</p>
            <button type="button" className="primary" onClick={onDebate}>
              Start debate <ArrowRight size={17} />
            </button>
          </div>
        </section>
      )}
    </main>
  );
}

export function BookReader({
  book,
  live,
  onDebate,
  onBookUpdated,
}: {
  book: Book;
  live: boolean;
  onDebate: () => void;
  onBookUpdated?: (next: Book) => void;
}) {
  if (book.source === "upload") {
    return (
      <UploadedPdfReader
        key={book.id}
        book={book}
        live={live}
        onDebate={onDebate}
        onBookUpdated={onBookUpdated}
      />
    );
  }
  return <CuratedStoryReader key={book.id} book={book} live={live} onDebate={onDebate} />;
}
