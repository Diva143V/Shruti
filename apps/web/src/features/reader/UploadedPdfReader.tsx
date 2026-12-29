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
import {
  chunkText,
  cleanTextForSpeech,
  type Book,
  type SourcePassage,
} from "@book-tale/shared";
import {
  clearStoredBookVoiceSettings,
  getBookPages,
  getReadingProgress,
  readLocalProgress,
  saveReadingProgress,
  speakMessage,
  updateBookStructure,
  writeLocalProgress,
} from "../../api";
import { audioEngine } from "../../audio/audioEngine";
import {
  isUsingBookSignatureVoice,
  readBookVoice,
  readSoundPrefs,
} from "../../audio/soundPrefs";
import { PdfPageCanvas } from "../../components/PdfPageCanvas";
import { SoundMixer } from "../../components/SoundMixer";
import { playChunk, speakInBrowser, startPageSound } from "./audioPlayback";

export function UploadedPdfReader({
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
    : Math.min(
        100,
        Math.round(((Math.min(currentPage, storyEnd) - storyStart + 1) / storySpan) * 100)
      );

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

  useEffect(() => {
    void attempt;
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
            await playChunk(chunk, signal, (duration) => {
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
          await speakInBrowser(part, signal, voice, startSound, { preferLocalVoice: true });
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
                  .map((block) => (
                    <p key={block}>{block.trim()}</p>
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

      <nav className="story-controls" aria-label="Reading controls">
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
      </nav>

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
