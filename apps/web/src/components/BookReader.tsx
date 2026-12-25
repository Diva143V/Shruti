import { useEffect, useMemo, useRef, useState } from "react";
import { ArrowLeft, ArrowRight, LoaderCircle, Square, Volume2 } from "lucide-react";
import type { Book } from "@book-tale/shared";
import { readStoredVoiceSettings, request, speakMessage } from "../api";
import { getBookStory, type StoryPage } from "../bookStories";
import "./BookReader.css";

function playChunk(chunk: string, signal: AbortSignal): Promise<void> {
  signal.throwIfAborted();
  const binary = window.atob(chunk);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) bytes[i] = binary.charCodeAt(i);
  const url = URL.createObjectURL(new Blob([bytes], { type: "audio/mpeg" }));
  const audio = new Audio(url);
  return new Promise((resolve, reject) => {
    function finish(error?: unknown) {
      signal.removeEventListener("abort", stop);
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
    audio.onended = () => finish();
    audio.onerror = () => finish(new Error("Unable to play audio."));
    void audio.play().catch(finish);
  });
}

function speakInBrowser(text: string, signal: AbortSignal): Promise<void> {
  signal.throwIfAborted();
  return new Promise((resolve, reject) => {
    if (!("speechSynthesis" in window) || !("SpeechSynthesisUtterance" in window)) {
      reject(new Error("Browser narration is unavailable."));
      return;
    }
    const speech = new SpeechSynthesisUtterance(text);
    speech.lang = "en";
    speech.rate = 0.92;
    function finish(error?: unknown) {
      signal.removeEventListener("abort", stop);
      speech.onend = speech.onerror = null;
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

export function BookReader({ book, live, onDebate }: {
  book: Book;
  live: boolean;
  onDebate: () => void;
}) {
  const isUpload = book.source === "upload";
  const story = useMemo(() => (isUpload ? undefined : getBookStory(book.id)), [book.id, isUpload]);
  const [excerpts, setExcerpts] = useState<StoryPage[]>();
  const [loadError, setLoadError] = useState("");
  const [attempt, setAttempt] = useState(0);
  const [index, setIndex] = useState(0);
  const [turn, setTurn] = useState<{ page: StoryPage; isLast: boolean; direction: "next" | "previous" }>();
  const [audioState, setAudioState] = useState<"idle" | "loading" | "playing">("idle");
  const [audioError, setAudioError] = useState("");
  const [fallbackNotice, setFallbackNotice] = useState("");
  const narration = useRef<AbortController | null>(null);
  const heading = useRef<HTMLHeadingElement>(null);

  useEffect(() => { heading.current?.focus(); }, []);
  useEffect(() => () => narration.current?.abort(), []);
  useEffect(() => {
    if (!isUpload) return;
    const controller = new AbortController();
    void request<{ pages: StoryPage[] }>(`/api/books/${encodeURIComponent(book.id)}/reading`, {
      signal: controller.signal,
    }).then(result => {
      if (!controller.signal.aborted) setExcerpts(result.pages);
    }).catch(() => {
      if (!controller.signal.aborted) setLoadError("Couldn’t load the PDF excerpts.");
    });
    return () => controller.abort();
  }, [book.id, isUpload, attempt]);

  const pages = isUpload ? excerpts : story;
  const page = pages?.[index];
  const last = Boolean(pages?.length && index === pages.length - 1);

  function stopNarration() {
    narration.current?.abort();
    narration.current = null;
    setAudioState("idle");
  }

  function changePage(direction: -1 | 1) {
    const next = index + direction;
    if (!page || !pages?.[next]) return;
    stopNarration();
    setAudioError("");
    setFallbackNotice("");
    setTurn({ page, isLast: last, direction: direction === 1 ? "next" : "previous" });
    setIndex(next);
  }

  async function listen() {
    if (!page || !pages) return;
    if (narration.current) {
      stopNarration();
      return;
    }
    const controller = new AbortController();
    narration.current = controller;
    const { signal } = controller;
    setAudioError("");
    setFallbackNotice("");
    try {
      const voice = live ? readStoredVoiceSettings() : undefined;
      for (let current = index; current < pages.length; current++) {
        const reading = pages[current];
        const isCurrentLast = current === pages.length - 1;
        const text = `${reading.title}. ${reading.text}`;
        let chunks: string[] = [];
        if (voice) {
          setAudioState("loading");
          try {
            ({ chunks } = await speakMessage(text, voice, signal));
          } catch (err) {
            signal.throwIfAborted();
            const detail = err instanceof Error && err.message ? err.message : "Sarvam voice unavailable";
            setFallbackNotice(`${detail} — using browser narration instead.`);
          }
          signal.throwIfAborted();
        }
        setAudioState("playing");
        if (chunks.length) {
          setFallbackNotice("");
          for (const chunk of chunks) {
            await playChunk(chunk, signal);
            signal.throwIfAborted();
          }
        } else {
          if (!voice) {
            setFallbackNotice("Using browser narration (enable live mode with a Sarvam key for Sarvam voices).");
          } else {
            setFallbackNotice((prev) => prev || "Sarvam voice returned empty audio — using browser narration instead.");
          }
          await speakInBrowser(text, signal);
          signal.throwIfAborted();
        }
        if (current + 1 < pages.length) {
          setTurn({ page: reading, isLast: isCurrentLast, direction: "next" });
          setIndex(current + 1);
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
        setAudioState("idle");
      }
    }
  }

  return (
    <main className="story-reader" onKeyDown={event => {
      if (event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return;
      if (event.key === "ArrowRight" || event.key === "ArrowLeft") {
        event.preventDefault();
        changePage(event.key === "ArrowRight" ? 1 : -1);
      }
    }}>
      <a className="story-back" href="#/library"><ArrowLeft size={17} /> Back to library</a>
      <header className="story-heading">
        <h1 ref={heading} tabIndex={-1}>{book.title}</h1>
        <p className="story-author">{book.author}</p>
        <p className="story-source">{isUpload ? "Selected excerpts from your PDF" : "An original companion story inspired by the book’s themes"}</p>
        <a className="story-back" href={`#/read/${encodeURIComponent(book.id)}`}>Open reading and translation tools <ArrowRight size={15} /></a>
      </header>
      {page ? (
        <>
          <div className="story-book">
            <article className="story-sheet" aria-live="polite" aria-atomic="true">
              <h2>{page.title}</h2>
              <p>{page.text}</p>
              {last && <p className="story-thesis"><strong>For the debate</strong> {book.thesis}</p>}
            </article>
            {turn && (
              <div
                className={`story-sheet story-turn story-turn-${turn.direction}`}
                key={index}
                aria-hidden="true"
                onAnimationEnd={() => setTurn(undefined)}
              >
                <h2>{turn.page.title}</h2>
                <p>{turn.page.text}</p>
                {turn.isLast && <p className="story-thesis"><strong>For the debate</strong> {book.thesis}</p>}
              </div>
            )}
          </div>
          <div className="story-controls" aria-label="Reading controls">
            <button type="button" className="outline story-prev" disabled={index === 0} onClick={() => changePage(-1)}>
              <ArrowLeft size={17} /> Previous
            </button>
            <button type="button" className="primary story-listen" onClick={() => void listen()}>
              {audioState === "loading" ? <LoaderCircle size={17} className="story-loading-icon" /> : audioState === "playing" ? <Square size={15} /> : <Volume2 size={17} />}
              {audioState === "loading" ? "Cancel loading" : audioState === "playing" ? "Stop narration" : "Listen"}
            </button>
            {last ? (
              <button type="button" className="primary story-next" onClick={() => { stopNarration(); onDebate(); }}>
                Start debate <ArrowRight size={17} />
              </button>
            ) : (
              <button type="button" className="outline story-next" onClick={() => changePage(1)}>
                Next page <ArrowRight size={17} />
              </button>
            )}
            <p className="story-count" aria-live="polite">Page {index + 1} of {pages?.length}</p>
          </div>
          {fallbackNotice && <p className="story-count" role="status">{fallbackNotice}</p>}
          {audioError && <p className="story-feedback" role="alert">{audioError}</p>}
        </>
      ) : (
        <section className="story-book">
          <div className="story-sheet story-empty">
            {isUpload && !excerpts && !loadError ? (
              <p role="status">Preparing your PDF excerpts…</p>
            ) : loadError ? (
              <>
                <p role="alert">{loadError}</p>
                <button type="button" className="outline" onClick={() => { setLoadError(""); setAttempt(attempt + 1); }}>Try again</button>
              </>
            ) : (
              <>
                <p>{isUpload ? "This PDF has no readable text excerpts." : "A companion story is unavailable for this title."}</p>
                <p>{book.thesis}</p>
                <button type="button" className="primary" onClick={onDebate}>Start debate <ArrowRight size={17} /></button>
              </>
            )}
          </div>
        </section>
      )}
    </main>
  );
}
