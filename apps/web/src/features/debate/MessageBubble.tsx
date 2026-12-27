import {
  AlertTriangle,
  BookOpen,
  Brain,
  Check,
  Copy,
  ExternalLink,
  FileText,
  Info,
  Loader2,
  ShieldCheck,
  Square,
  UserRound,
  Users,
  Volume2,
} from "lucide-react";
import type { Turn } from "./types";

export function MessageBubble({
  message,
  index,
  voiceReady,
  speakerName,
  speechActive,
  speechBusy,
  speechError,
  copied,
  onSpeak,
  onCopy,
}: {
  message: Turn;
  index: number;
  voiceReady: boolean;
  speakerName: string;
  speechActive: boolean;
  speechBusy: boolean;
  speechError?: string;
  copied: boolean;
  onSpeak: (content: string, index: number) => void;
  onCopy: (content: string, index: number) => void;
}) {
  const isUser = message.role === "user";
  const turnNumber = Math.floor(index / 2) + 1;
  const grounding = message.grounding;
  const hasWarning = grounding?.status === "unverified_citations";
  const isGrounded = grounding?.status === "grounded";
  const isInsufficient = grounding?.status === "insufficient_evidence";
  const sycophancy = grounding?.sycophancyFlags ?? [];
  const recalled = message.recalledMemories ?? [];
  const groupMem = message.groupMemories ?? [];

  return (
    <article className={`message ${message.role}`}>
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
          {!isUser && isGrounded && (
            <span
              className="grounding-badge verified"
              title="All cited PDF pages and quotes matched retrieved passages"
            >
              <ShieldCheck size={12} />
              {grounding.verifiedPages.length > 0
                ? `Verified p. ${grounding.verifiedPages.join(", ")}`
                : "Verified PDF refs"}
            </span>
          )}
          {!isUser && hasWarning && (
            <span
              className="grounding-badge warning"
              title="One or more citations or quotes could not be verified in the retrieved passages"
            >
              <AlertTriangle size={12} />
              Check citations
            </span>
          )}
          {!isUser && isInsufficient && (
            <span className="grounding-badge muted">
              <Info size={12} />
              Limited PDF evidence
            </span>
          )}
          {!isUser && sycophancy.length > 0 && (
            <span
              className="grounding-badge sycophancy"
              title={`Soft-agreement phrasing detected: ${sycophancy.join(", ")}`}
            >
              Soft agreement
            </span>
          )}
          {!isUser && (
            <div className="message-meta-actions">
              {voiceReady && (
                <button
                  type="button"
                  className={`speak-button${speechActive ? " playing" : ""}`}
                  onClick={() => onSpeak(message.content, index)}
                  aria-label={speechActive || speechBusy ? "Stop narration" : "Narrate response"}
                  aria-pressed={speechActive}
                  title={speechActive ? "Stop narration" : `Narrate with ${speakerName}`}
                >
                  {speechBusy ? (
                    <>
                      <Loader2 size={13} className="spin" /> Loading…
                    </>
                  ) : speechActive ? (
                    <>
                      <Square size={11} fill="currentColor" /> Stop
                    </>
                  ) : (
                    <>
                      <Volume2 size={13} /> Listen
                    </>
                  )}
                </button>
              )}
              <button
                type="button"
                className="copy-button"
                onClick={() => onCopy(message.content, index)}
                aria-label="Copy response"
              >
                {copied ? (
                  <>
                    <Check size={13} /> Copied
                  </>
                ) : (
                  <>
                    <Copy size={13} /> Copy
                  </>
                )}
              </button>
            </div>
          )}
        </div>
        <div className="message-bubble">
          <p>{message.content}</p>
          {!isUser && speechError && (
            <p className="inline-speak-error" role="alert">
              {speechError}
            </p>
          )}

          {!isUser && !!message.verseRefs?.length && (
            <div className="verse-chip-row" aria-label="Cited Viśvarūpa verses">
              {message.verseRefs
                .filter((ref) => ref.url.startsWith("https://visvarupa.pages.dev/"))
                .map((ref) => (
                  <a
                    key={ref.locus}
                    href={ref.url}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="verse-chip"
                    title={ref.excerpt ? `${ref.label}: ${ref.excerpt}` : ref.label}
                  >
                    <BookOpen size={11} aria-hidden="true" />
                    <span>{ref.locus}</span>
                    <ExternalLink size={11} aria-hidden="true" />
                  </a>
                ))}
            </div>
          )}

          {!isUser && (recalled.length > 0 || groupMem.length > 0) && (
            <div className="memory-badges-row">
              {recalled.length > 0 && (
                <details className="memory-badge private">
                  <summary>
                    <Brain size={12} /> From your past debates ({recalled.length})
                  </summary>
                  <ul>
                    {recalled.map((mem, memIdx) => (
                      <li key={mem.id ?? memIdx}>
                        {mem.bookTitle && <strong>{mem.bookTitle}: </strong>}
                        {mem.text}
                      </li>
                    ))}
                  </ul>
                </details>
              )}
              {groupMem.length > 0 && (
                <details className="memory-badge group">
                  <summary>
                    <Users size={12} /> From your reading group ({groupMem.length})
                  </summary>
                  <ul>
                    {groupMem.map((mem) => (
                      <li key={mem.id}>
                        {mem.distilledArgument}
                        {mem.counterQuestion && <em> — {mem.counterQuestion}</em>}
                      </li>
                    ))}
                  </ul>
                </details>
              )}
            </div>
          )}

          {hasWarning && grounding && (
            <details className="citation-warning-detail">
              <summary>
                <AlertTriangle size={13} />
                Unverified reference details
              </summary>
              <div className="warning-detail-body">
                {grounding.unverifiedPages.length > 0 && (
                  <p>
                    <strong>Unverified page refs:</strong>{" "}
                    {grounding.unverifiedPages.map((p) => `p. ${p}`).join(", ")} (not in the
                    retrieved passage packet).
                  </p>
                )}
                {grounding.flaggedQuotes.length > 0 && (
                  <p>
                    <strong>Quotes not matched verbatim:</strong>{" "}
                    {grounding.flaggedQuotes.map((q) => `“${q}”`).join(" · ")}
                  </p>
                )}
              </div>
            </details>
          )}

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
                    <span className="source-page-pill">PDF page {source.page}</span>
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
}
