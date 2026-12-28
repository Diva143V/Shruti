import type {
  Book,
  BookReferenceLink,
  VoiceOptionsResponse,
  VoiceSettings,
} from "@book-tale/shared";
import { ArrowLeft, ArrowRight, ExternalLink, LoaderCircle, Square, Volume2 } from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
import {
  clearStoredBookVoiceSettings,
  getReadingProgress,
  getVisvarupaContext,
  getVoiceOptions,
  readLocalProgress,
  saveReadingProgress,
  speakMessage,
  writeLocalProgress,
  writeStoredVoiceSettings,
} from "../../api";
import { audioEngine } from "../../audio/audioEngine";
import {
  buildBookSignatureVoice,
  isUsingBookSignatureVoice,
  readBookVoice,
  readSoundPrefs,
} from "../../audio/soundPrefs";
import { getBookStory, type StoryPage, type StorySourceKind } from "../../bookStories";
import { SoundMixer } from "../../components/SoundMixer";
import { VoiceSettingsPanel } from "../../components/VoiceSettingsPanel";
import { playChunk, speakInBrowser, startPageSound } from "./audioPlayback";
import { editionSources, type ReadingEdition, splitNarration } from "./editions";

const SOURCE_LABELS: Record<StorySourceKind, string> = {
  "companion-story": "An original companion story inspired by the book’s themes",
  "sacred-study-guide": "Viśvarūpa locus-anchored study guide · Live verse context when online",
};

function extractLocus(url?: string): string | undefined {
  if (!url) return undefined;
  try {
    const locus = new URL(url).searchParams.get("v")?.trim();
    return locus && /^[a-z]{2,4}:[a-z0-9.]+$/i.test(locus) ? locus : undefined;
  } catch {
    return undefined;
  }
}

type ReaderProps = { book: Book; live: boolean; onDebate: () => void };

export function CuratedStoryReader(props: ReaderProps) {
  const { book } = props;
  const isClassic = book.collection === "classics";
  const source = isClassic ? editionSources[book.id] : undefined;
  const [edition, setEdition] = useState<ReadingEdition>();
  const [failure, setFailure] = useState(false);
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    if (!source || attempt < 0) return;
    const controller = new AbortController();
    void fetch(`/editions/${book.id}.json`, { signal: controller.signal })
      .then(async (res) => {
        if (!res.ok) throw new Error("Edition unavailable");
        const data = (await res.json()) as ReadingEdition;
        if (!controller.signal.aborted) setEdition(data);
      })
      .catch(() => {
        if (!controller.signal.aborted) setFailure(true);
      });
    return () => controller.abort();
  }, [book.id, source, attempt]);

  if (isClassic && !edition) {
    return (
      <main className="story-reader">
        <a className="story-back" href="#/library">
          <ArrowLeft size={17} /> Back to library
        </a>
        <header className="story-heading">
          <h1>{book.title}</h1>
          <p role="status">
            {!source
              ? "A full edition is unavailable for this title."
              : failure
                ? "The full edition could not be loaded."
                : "Opening the full edition…"}
          </p>
          {failure && (
            <button
              type="button"
              className="outline"
              onClick={() => {
                setFailure(false);
                setAttempt((value) => value + 1);
              }}
            >
              Try again
            </button>
          )}
        </header>
      </main>
    );
  }

  return <StoryReader {...props} key={book.id} edition={edition} />;
}

function StoryReader({
  book,
  live,
  onDebate,
  edition,
}: ReaderProps & { edition?: ReadingEdition }) {
  const progressId = edition ? `${book.id}-full-edition-v1` : book.id;
  const story = useMemo(
    () =>
      edition
        ? edition.chapters.flatMap((chapter, chapterIndex) =>
            chapter.map(
              (paragraphs, pageIndex): StoryPage => ({
                title: `Chapter ${chapterIndex + 1} · Page ${pageIndex + 1}`,
                sourceKind: "companion-story",
                paragraphs,
              })
            )
          )
        : getBookStory(book.id),
    [book.id, edition]
  );
  const chapterStarts = useMemo(() => {
    let start = 0;
    return (
      edition?.chapters.map((chapter) => {
        const first = start;
        start += chapter.length;
        return first;
      }) ?? []
    );
  }, [edition]);
  const totalPages = story?.length ?? 0;
  const [index, setIndex] = useState(() => {
    const saved = readLocalProgress(progressId);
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
  const [liveVerse, setLiveVerse] = useState<BookReferenceLink | null>(null);
  const [liveVerseLoading, setLiveVerseLoading] = useState(false);
  const stopPreviewRef = useRef<(() => void) | null>(null);
  const visvarupaCacheRef = useRef(new Map<string, BookReferenceLink | null>());
  // The curated reader text is English; translations use their own language settings.
  const voice: VoiceSettings = { ...savedVoice, languageCode: "en-IN" };
  const usingBookVoice =
    voice.ttsModel === "bulbul:v4-flash" && isUsingBookSignatureVoice(book, voice);
  const voiceLabel =
    voiceOptions?.models
      .find((model) => model.id === voice.ttsModel)
      ?.speakers.find((speaker) => speaker.id === voice.speaker)?.label ?? voice.speaker;

  useEffect(() => {
    if (!totalPages) return;
    const controller = new AbortController();
    void getReadingProgress(progressId, controller.signal)
      .then(({ progress }) => {
        if (controller.signal.aborted || !progress) return;
        const local = readLocalProgress(progressId);
        if (!local || Date.parse(progress.updatedAt) >= Date.parse(local.updatedAt)) {
          setIndex(Math.max(0, Math.min(progress.currentPage, totalPages) - 1));
        }
      })
      .catch(() => {})
      .finally(() => {
        if (!controller.signal.aborted) setProgressReady(true);
      });
    return () => controller.abort();
  }, [progressId, totalPages]);

  useEffect(() => {
    if (!progressReady || !totalPages) return;
    const progress = { currentPage: index + 1, totalPages, completed: index + 1 === totalPages };
    writeLocalProgress({ ...progress, bookId: progressId, updatedAt: new Date().toISOString() });
    const timer = window.setTimeout(() => {
      void saveReadingProgress(progressId, progress).catch(() => {});
    }, 350);
    return () => window.clearTimeout(timer);
  }, [progressId, index, progressReady, totalPages]);

  useEffect(() => {
    const controller = new AbortController();
    void getVoiceOptions(controller.signal)
      .then(setVoiceOptions)
      .catch(() => {});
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

  const chapterIndex = Math.max(
    0,
    chapterStarts.reduce((current, start, i) => (start <= index ? i : current), 0)
  );
  const page = story?.[index];
  const last = Boolean(story?.length && index === story.length - 1);
  const activeSourceKind = page?.sourceKind;
  const activeLocus = useMemo(
    () => (page?.sourceKind === "sacred-study-guide" ? extractLocus(page.visvarupaUrl) : undefined),
    [page?.sourceKind, page?.visvarupaUrl]
  );

  useEffect(() => {
    if (!activeLocus || !book.mcpCorpus || activeSourceKind !== "sacred-study-guide") {
      setLiveVerse(null);
      setLiveVerseLoading(false);
      return;
    }
    const cacheKey = `${book.id}::${activeLocus}`;
    if (visvarupaCacheRef.current.has(cacheKey)) {
      setLiveVerse(visvarupaCacheRef.current.get(cacheKey) ?? null);
      setLiveVerseLoading(false);
      return;
    }
    if (typeof navigator !== "undefined" && navigator.onLine === false) {
      setLiveVerse(null);
      setLiveVerseLoading(false);
      return;
    }
    const controller = new AbortController();
    setLiveVerse(null);
    setLiveVerseLoading(true);
    void getVisvarupaContext(book.id, { locus: activeLocus }, controller.signal)
      .then(({ refs }) => {
        if (controller.signal.aborted) return;
        const first = refs[0] ?? null;
        visvarupaCacheRef.current.set(cacheKey, first);
        setLiveVerse(first);
      })
      .catch(() => {
        if (controller.signal.aborted) return;
        visvarupaCacheRef.current.set(cacheKey, null);
        setLiveVerse(null);
      })
      .finally(() => {
        if (!controller.signal.aborted) setLiveVerseLoading(false);
      });
    return () => controller.abort();
  }, [activeLocus, activeSourceKind, book.id, book.mcpCorpus]);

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
        const sections = edition ? splitNarration(text) : [text];
        let soundStarted = false;
        const onSoundStart = (duration?: number) => {
          if (!soundStarted) {
            soundStarted = true;
            startSound(sections.length === 1 ? duration : undefined);
          }
        };
        for (const section of sections) {
          let chunks: string[] = [];
          if (live) {
            setAudioState("loading");
            try {
              ({ chunks } = await speakMessage(section, voice, signal, book.audioProfile?.mood));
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
            for (const chunk of chunks) {
              await playChunk(
                chunk,
                signal,
                chunks.length === 1 ? onSoundStart : () => onSoundStart()
              );
              signal.throwIfAborted();
            }
          } else {
            setFallbackNotice(
              (prev) =>
                prev ||
                (live
                  ? "Sarvam voice returned empty audio — using browser narration instead."
                  : "Using browser narration (enable live mode with a Sarvam key for Sarvam voices).")
            );
            await speakInBrowser(section, signal, voice, onSoundStart);
            signal.throwIfAborted();
          }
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
          event.altKey ||
          event.ctrlKey ||
          event.metaKey ||
          event.shiftKey ||
          (event.target instanceof HTMLElement && event.target.closest("input, textarea, select"))
        ) {
          return;
        }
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
        <p className="story-source">
          {edition ? (
            <>
              Full public-domain text ·{" "}
              <a href={editionSources[book.id].url} target="_blank" rel="noreferrer">
                {editionSources[book.id].label}
              </a>
            </>
          ) : page ? (
            SOURCE_LABELS[page.sourceKind]
          ) : (
            "Curated reading guide"
          )}
        </p>
        {edition && (
          <div className="edition-nav">
            <label>
              Chapter
              <select
                aria-label="Chapter"
                value={chapterIndex}
                disabled={!progressReady}
                onChange={(event) => changePage(chapterStarts[Number(event.target.value)] - index)}
              >
                {chapterStarts.map((start, chapter) => (
                  <option key={start} value={chapter}>
                    {chapter + 1} of {chapterStarts.length}
                  </option>
                ))}
              </select>
            </label>
            <label>
              Page in chapter
              <select
                aria-label="Page in chapter"
                value={index}
                disabled={!progressReady}
                onChange={(event) => changePage(Number(event.target.value) - index)}
              >
                {edition.chapters[chapterIndex]?.map((chapterPage, pageIndex) => (
                  <option
                    key={`${chapterIndex}-${chapterPage[0]?.slice(0, 32) ?? "empty"}`}
                    value={chapterStarts[chapterIndex] + pageIndex}
                  >
                    {pageIndex + 1}
                  </option>
                ))}
              </select>
            </label>
          </div>
        )}
        <a className="story-back" href={`#/read/${encodeURIComponent(book.id)}`}>
          Open reading and translation tools <ArrowRight size={15} />
        </a>
      </header>
      {page ? (
        <>
          <div className="story-sound-bar">
            <SoundMixer book={book} usingBookVoice={usingBookVoice} />
            <div className="story-narrator">
              <p>
                {live
                  ? `Sarvam · ${(usingBookVoice && book.audioProfile?.narratorLabel) || voiceLabel}`
                  : "Browser narration · Sarvam live mode is off"}
              </p>
              <VoiceSettingsPanel
                bookId={book.id}
                idPrefix="story-narrator"
                activeMode={live ? "live" : "demo"}
                voiceOptions={voiceOptions}
                voiceSettings={voice}
                onChange={(next) => {
                  if (narration.current) stopNarration();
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
              {page.citation && <p className="story-citation">{page.citation}</p>}
              <h2>{page.title}</h2>
              <div className={edition ? "story-paragraphs edition-prose" : "story-paragraphs"}>
                {page.paragraphs.map((paragraph) => (
                  <p key={paragraph}>{paragraph}</p>
                ))}
              </div>
              {page.visvarupaUrl && (
                <div className="story-reference-box">
                  <a
                    className="story-visvarupa-link"
                    href={page.visvarupaUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                  >
                    Open in Viśvarūpa <ExternalLink size={14} />
                  </a>
                  {liveVerseLoading && (
                    <span className="story-live-status">Checking live Viśvarūpa excerpt…</span>
                  )}
                  {!liveVerseLoading && liveVerse?.excerpt && (
                    <blockquote className="story-live-excerpt">
                      <span className="story-live-label">
                        Live from Viśvarūpa · {liveVerse.label}
                      </span>
                      <p>{liveVerse.excerpt}</p>
                    </blockquote>
                  )}
                </div>
              )}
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
                <div className={edition ? "story-paragraphs edition-prose" : "story-paragraphs"}>
                  {turn.page.paragraphs.map((paragraph) => (
                    <p key={paragraph}>{paragraph}</p>
                  ))}
                </div>
                {turn.isLast && (
                  <p className="story-thesis">
                    <strong>For the debate</strong> {book.thesis}
                  </p>
                )}
              </div>
            )}
          </div>
          <nav className="story-controls" aria-label="Reading controls">
            <button
              type="button"
              className="outline story-prev"
              disabled={!progressReady || index === 0}
              onClick={() => changePage(-1)}
            >
              <ArrowLeft size={17} /> Previous
            </button>
            <button
              type="button"
              className="primary story-listen"
              disabled={!progressReady}
              onClick={() => void listen()}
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
              <button
                type="button"
                className="outline story-next"
                disabled={!progressReady}
                onClick={() => changePage(1)}
              >
                Next page <ArrowRight size={17} />
              </button>
            )}
            <p className="story-count" aria-live="polite">
              Page {index + 1} of {story?.length}
            </p>
          </nav>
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
            <p>A curated reading excerpt or study guide is unavailable for this title.</p>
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
