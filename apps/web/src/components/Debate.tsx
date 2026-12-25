import { useEffect, useMemo, useRef, useState } from "react";
import {
  ArrowLeft,
  ArrowUp,
  BookOpen,
  Check,
  ChevronDown,
  ChevronUp,
  Copy,
  FileText,
  Info,
  Mic,
  RotateCcw,
  Sparkles,
  Square,
  UserRound,
  X,
} from "lucide-react";
import type {
  Book,
  DebateResponse,
  HealthResponse,
  Message,
  SourcePassage,
} from "@book-tale/shared";
import { request } from "../api";
import { BookCover } from "./BookCover";
import { BookDialog } from "./BookDialog";

interface Turn extends Message {
  sources?: SourcePassage[];
}

const MAX_MESSAGES = 24;
const MAX_TURNS = MAX_MESSAGES / 2;

function getStarterPrompts(book: Book): string[] {
  if (book.source === "upload") {
    return [
      "What is the strongest argument in this PDF, and where might it fall short?",
      "Challenge the author’s core assumption using a real-world counterexample.",
      "Which passage in this book deserves the most skepticism?",
    ];
  }
  if (book.genre === "Philosophy") {
    return [
      `I disagree with this idea from ${book.title} — isn’t it unrealistic in everyday life?`,
      "What modern situation would break this argument completely?",
      "What is the strongest counterargument a critic would raise against this thesis?",
    ];
  }
  if (book.genre === "Novels") {
    return [
      `Was the main conflict in ${book.title} really avoidable, or does the author make it seem too simple?`,
      "Which character’s decision do you think is hardest to defend?",
      "Does this theme still hold up in today’s world, or has society outgrown it?",
    ];
  }
  return [
    `This sounds ideal in ${book.title}, but who gets left out of that vision?`,
    "What concrete tradeoff does the author gloss over here?",
    "Would this argument convince someone with fewer privileges or more responsibilities?",
  ];
}

export function Debate({
  book,
  books,
  health,
  onSelect,
  onEnd,
}: {
  book: Book;
  books: Book[];
  health?: HealthResponse;
  onSelect: (book: Book) => void;
  onEnd: () => void;
}) {
  const [messages, setMessages] = useState<Turn[]>([]);
  const [draft, setDraft] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [context, setContext] = useState(false);
  const [thesisCollapsed, setThesisCollapsed] = useState(false);
  const [copiedIndex, setCopiedIndex] = useState<number | null>(null);

  const controller = useRef<AbortController | null>(null);
  const threadEnd = useRef<HTMLDivElement>(null);
  const textareaRef = useRef<HTMLTextAreaElement>(null);

  const starterPrompts = useMemo(() => getStarterPrompts(book), [book]);
  const userTurnCount = Math.ceil(messages.length / 2);
  const isComplete = messages.length >= MAX_MESSAGES;
  const remainingChars = 4000 - draft.length;

  useEffect(() => () => controller.current?.abort(), []);

  useEffect(() => {
    if (messages.length || busy) {
      threadEnd.current?.scrollIntoView({ block: "end", behavior: "smooth" });
    }
  }, [messages, busy]);

  useEffect(() => {
    const el = textareaRef.current;
    if (!el) return;
    el.style.height = "auto";
    el.style.height = `${Math.min(el.scrollHeight, 180)}px`;
  }, [draft]);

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
        body: JSON.stringify({ bookId: book.id, messages: next }),
        signal: active.signal,
      });
      setMessages((previous) => [
        ...previous,
        next[next.length - 1],
        { ...result.message, sources: result.sources },
      ]);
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

  function handleSubmit(event: React.FormEvent) {
    event.preventDefault();
    void sendText(draft);
  }

  function handleKeyDown(event: React.KeyboardEvent<HTMLTextAreaElement>) {
    if (event.key === "Enter" && !event.shiftKey) {
      event.preventDefault();
      if (!busy && draft.trim() && !isComplete) {
        void sendText(draft);
      }
    }
  }

  function handleStop() {
    controller.current?.abort();
    controller.current = null;
    setBusy(false);
  }

  function handleReset() {
    controller.current?.abort();
    controller.current = null;
    setBusy(false);
    setMessages([]);
    setDraft("");
    setError("");
    setThesisCollapsed(false);
    textareaRef.current?.focus();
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
      <aside className="bookshelf" aria-label="Bookshelf">
        <div className="sidebar-current">
          <div className="sidebar-cover">
            <BookCover book={book} />
          </div>
          <div className="sidebar-current-info">
            <span className="pill pill-genre pill-sm">{book.genre}</span>
            <h2>{book.title}</h2>
            <p>{book.author}</p>
          </div>
          <button
            type="button"
            className="outline btn-sm btn-block"
            onClick={() => setContext(true)}
          >
            <Info size={14} /> Book context
          </button>
        </div>

        <div className="session-meter">
          <div className="session-meter-row">
            <span>Session progress</span>
            <strong>
              {userTurnCount} / {MAX_TURNS} turns
            </strong>
          </div>
          <div className="meter-track" aria-hidden="true">
            <div
              className="meter-fill"
              style={{ width: `${Math.min(100, (userTurnCount / MAX_TURNS) * 100)}%` }}
            />
          </div>
        </div>

        <div className="shelf-section">
          <span className="eyebrow shelf-eyebrow">Switch book</span>
          <div className="shelf-list">
            {books.map((item) => {
              const active = item.id === book.id;
              return (
                <button
                  type="button"
                  key={item.id}
                  disabled={busy}
                  onClick={() => onSelect(item)}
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
              className="ghost btn-sm mobile-only-btn"
              onClick={() => setContext(true)}
              aria-label="View book context"
            >
              <Info size={16} /> Context
            </button>
            {messages.length > 0 && (
              <button
                type="button"
                className="ghost btn-sm"
                onClick={handleReset}
                title="Start conversation over"
              >
                <RotateCcw size={15} />
                <span className="hide-xs">Restart</span>
              </button>
            )}
            <button type="button" className="outline btn-sm" onClick={onEnd}>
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
                      {thesisCollapsed ? (
                        <ChevronDown size={16} />
                      ) : (
                        <ChevronUp size={16} />
                      )}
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

            <div className="conversation" aria-live="polite">
              {messages.length === 0 ? (
                <div className="conversation-empty">
                  <div className="empty-emblem">
                    <Sparkles size={22} strokeWidth={1.6} />
                  </div>
                  <h2>Where do you disagree?</h2>
                  <p>
                    Push back on the thesis with an objection, a counterexample,
                    or a question — or start with one of these prompts.
                  </p>
                  <div className="starter-grid">
                    {starterPrompts.map((prompt) => (
                      <button
                        type="button"
                        key={prompt}
                        className="starter-chip"
                        disabled={busy}
                        onClick={() => void sendText(prompt)}
                      >
                        <span>{prompt}</span>
                        <ArrowUp size={14} className="starter-arrow" />
                      </button>
                    ))}
                  </div>
                </div>
              ) : (
                messages.map((message, index) => {
                  const isUser = message.role === "user";
                  const turnNumber = Math.floor(index / 2) + 1;
                  return (
                    <article
                      className={`message ${message.role}`}
                      key={`${index}-${message.role}`}
                    >
                      <div className="message-avatar" aria-hidden="true">
                        {isUser ? (
                          <UserRound size={18} strokeWidth={1.8} />
                        ) : (
                          <BookOpen size={18} strokeWidth={1.8} />
                        )}
                      </div>
                      <div className="message-content">
                        <div className="message-meta">
                          <h3>{isUser ? "You" : "AI debate partner"}</h3>
                          <span className="turn-tag">Turn {turnNumber}</span>
                          {!isUser && (
                            <button
                              type="button"
                              className="copy-button"
                              onClick={() => void handleCopy(message.content, index)}
                              aria-label="Copy response"
                            >
                              {copiedIndex === index ? (
                                <>
                                  <Check size={13} /> Copied
                                </>
                              ) : (
                                <>
                                  <Copy size={13} /> Copy
                                </>
                              )}
                            </button>
                          )}
                        </div>
                        <div className="message-bubble">
                          <p>{message.content}</p>
                          {!!message.sources?.length && (
                            <details className="sources">
                              <summary>
                                <FileText size={14} />
                                {message.sources.length} retrieved PDF{" "}
                                {message.sources.length === 1 ? "passage" : "passages"}
                              </summary>
                              <div className="sources-list">
                                {message.sources.map((source, sourceIndex) => (
                                  <blockquote key={sourceIndex}>
                                    <span className="source-page-pill">
                                      PDF page {source.page}
                                    </span>
                                    <p>{source.text}</p>
                                  </blockquote>
                                ))}
                              </div>
                            </details>
                          )}
                        </div>
                      </div>
                    </article>
                  );
                })
              )}

              {busy && (
                <article className="message assistant thinking-message" role="status">
                  <div className="message-avatar" aria-hidden="true">
                    <BookOpen size={18} strokeWidth={1.8} />
                  </div>
                  <div className="message-content">
                    <div className="message-meta">
                      <h3>AI debate partner</h3>
                      <span className="turn-tag">Thinking…</span>
                    </div>
                    <div className="thinking-bubble">
                      <span className="typing-dots" aria-hidden="true">
                        <span />
                        <span />
                        <span />
                      </span>
                      <span>Considering your argument…</span>
                    </div>
                  </div>
                </article>
              )}

              {isComplete && (
                <div className="session-complete-card">
                  <h3>That’s a full 12-turn debate.</h3>
                  <p>
                    You’ve explored {book.title} thoroughly. Start a fresh round
                    or switch to another book on your shelf.
                  </p>
                  <div className="session-complete-actions">
                    <button type="button" className="primary btn-sm" onClick={handleReset}>
                      <RotateCcw size={15} /> Start a new debate
                    </button>
                    <button type="button" className="outline btn-sm" onClick={onEnd}>
                      Browse library
                    </button>
                  </div>
                </div>
              )}

              <div ref={threadEnd} />
            </div>
          </div>
        </div>

        <div className="composer-dock">
          <div className="debate-inner">
            {error && (
              <div role="alert" className="error-banner composer-error">
                <span>{error}</span>
                <button
                  type="button"
                  className="icon-button"
                  aria-label="Dismiss error"
                  onClick={() => setError("")}
                >
                  <X size={16} />
                </button>
              </div>
            )}

            <form className="composer" onSubmit={handleSubmit}>
              <label htmlFor="argument" className="visually-hidden">
                Your argument
              </label>
              <textarea
                ref={textareaRef}
                id="argument"
                placeholder={
                  isComplete
                    ? "Session complete — restart above to continue debating."
                    : "Challenge the thesis, share a counterexample, or ask a question…"
                }
                rows={1}
                maxLength={4000}
                value={draft}
                disabled={busy || isComplete}
                onChange={(event) => setDraft(event.target.value)}
                onKeyDown={handleKeyDown}
              />

              <div className="composer-toolbar">
                <div className="composer-left-tools">
                  <button
                    type="button"
                    className="voice-chip"
                    disabled
                    aria-describedby="voice-status"
                    title="Voice push-to-talk is coming next"
                  >
                    <Mic size={15} />
                    <span>Voice</span>
                    <span className="soon-tag">Soon</span>
                  </button>
                  <span id="voice-status" className="visually-hidden">
                    Voice is coming next. You can debate by typing.
                  </span>
                  {draft.length > 3000 && (
                    <span
                      className={`char-counter${remainingChars < 200 ? " low" : ""}`}
                    >
                      {remainingChars} left
                    </span>
                  )}
                </div>

                {busy ? (
                  <button
                    type="button"
                    className="stop-button"
                    onClick={handleStop}
                    aria-label="Stop generating"
                  >
                    <Square size={14} fill="currentColor" />
                    <span>Stop</span>
                  </button>
                ) : (
                  <button
                    type="submit"
                    className="primary send-button"
                    aria-label="Send argument"
                    disabled={!draft.trim() || isComplete}
                  >
                    <span>Send</span>
                    <ArrowUp size={16} />
                  </button>
                )}
              </div>
            </form>

            <div className="debate-footer">
              <small>
                {health?.mode === "live"
                  ? "Live AI debate · Check interpretations against the book."
                  : "Demo mode · Scripted replies · No credits used."}
              </small>
              <small className="kbd-hint">
                <kbd>Enter</kbd> to send · <kbd>Shift</kbd>+<kbd>Enter</kbd> newline
              </small>
            </div>
          </div>
        </div>
      </section>

      {context && (
        <BookDialog
          book={book}
          inDebate
          onClose={() => setContext(false)}
          onStart={() => setContext(false)}
        />
      )}
    </main>
  );
}
