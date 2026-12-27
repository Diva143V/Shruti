import type { RefObject } from "react";
import { ArrowUp, Mic, MicOff, Square, X } from "lucide-react";
import {
  SMART_ACTION_CHIPS,
  SOCRATIC_PERSONAS,
  type DebatePassageSeed,
  type SocraticPersonaId,
  type SpokenSegment,
  type VoiceSessionState,
} from "@book-tale/shared";

export function Composer({
  textareaRef,
  draft,
  error,
  passageSeed,
  interruptedSegment,
  voiceState,
  partialCaption,
  voiceAvailable,
  micBlocked,
  busy,
  digestSpeaking,
  isAnyBusy,
  isComplete,
  remainingChars,
  activeMode,
  persona,
  onPersonaChange,
  onDraftChange,
  onKeyDown,
  onSubmit,
  onDismissError,
  onDismissPassageSeed,
  onClearInterrupted,
  onVoiceToggle,
  onStop,
}: {
  textareaRef: RefObject<HTMLTextAreaElement | null>;
  draft: string;
  error: string;
  passageSeed: DebatePassageSeed | null;
  interruptedSegment?: SpokenSegment;
  voiceState: VoiceSessionState;
  partialCaption: string;
  voiceAvailable: boolean;
  micBlocked: boolean;
  busy: boolean;
  digestSpeaking: boolean;
  isAnyBusy: boolean;
  isComplete: boolean;
  remainingChars: number;
  activeMode: "demo" | "live";
  persona: SocraticPersonaId;
  onPersonaChange: (persona: SocraticPersonaId) => void;
  onDraftChange: (value: string) => void;
  onKeyDown: (event: React.KeyboardEvent<HTMLTextAreaElement>) => void;
  onSubmit: (event: React.FormEvent) => void;
  onDismissError: () => void;
  onDismissPassageSeed: () => void;
  onClearInterrupted: () => void;
  onVoiceToggle: () => void;
  onStop: () => void;
}) {
  return (
    <div className="composer-dock">
      <div className="debate-inner">
        {error && (
          <div role="alert" className="error-banner composer-error">
            <span>{error}</span>
            <button
              type="button"
              className="icon-button"
              aria-label="Dismiss error"
              onClick={onDismissError}
            >
              <X size={16} />
            </button>
          </div>
        )}

        {passageSeed && (
          <div className="debate-passage-seed" role="status">
            <span>
              <strong>Passage from Read ({passageSeed.label}):</strong> “
              {passageSeed.text.slice(0, 120)}
              {passageSeed.text.length > 120 ? "…" : ""}”
            </span>
            <button
              type="button"
              className="icon-button"
              aria-label="Dismiss passage context"
              onClick={onDismissPassageSeed}
            >
              <X size={14} />
            </button>
          </div>
        )}

        {interruptedSegment && (
          <div className="interrupted-pill" role="status">
            <span>
              Responding to interrupted brief: “{interruptedSegment.text.slice(0, 90)}
              {interruptedSegment.text.length > 90 ? "…" : ""}”
            </span>
            <button
              type="button"
              className="icon-button"
              aria-label="Clear interrupted context"
              onClick={onClearInterrupted}
            >
              <X size={14} />
            </button>
          </div>
        )}

        {(voiceState === "listening" || voiceState === "finalizing") && (
          <div className="caption-strip" aria-live="polite" role="status">
            <span className="caption-dot" aria-hidden="true" />
            <span>
              {voiceState === "finalizing"
                ? "Finalizing what you said…"
                : partialCaption || "Listening… click the mic again to send."}
            </span>
          </div>
        )}

        {!isComplete && (
          <div className="debate-v2-controls" aria-label="Socratic persona and quick actions">
            <label className="visually-hidden" htmlFor="debate-persona-select">
              Debate persona
            </label>
            <select
              id="debate-persona-select"
              className="debate-persona-select"
              value={persona}
              disabled={isAnyBusy}
              onChange={(e) => onPersonaChange(e.target.value as SocraticPersonaId)}
              title="Choose Socratic debate persona"
            >
              {SOCRATIC_PERSONAS.map((opt) => (
                <option key={opt.id} value={opt.id}>
                  {opt.label}
                </option>
              ))}
            </select>
            {SMART_ACTION_CHIPS.slice(0, 4).map((chip) => (
              <button
                key={chip.id}
                type="button"
                className="debate-action-chip"
                disabled={isAnyBusy}
                onClick={() => {
                  onDraftChange(chip.prompt);
                  textareaRef.current?.focus();
                }}
              >
                {chip.label}
              </button>
            ))}
          </div>
        )}

        <form className="composer" onSubmit={onSubmit}>
          <label htmlFor="argument" className="visually-hidden">
            Your argument
          </label>
          <textarea
            ref={textareaRef}
            id="argument"
            name="argument"
            placeholder={
              isComplete
                ? "Session complete — restart above to continue debating."
                : "Challenge the thesis, share a counterexample, or ask a question…"
            }
            rows={1}
            maxLength={4000}
            value={draft}
            disabled={isAnyBusy || isComplete}
            onChange={(event) => onDraftChange(event.target.value)}
            onKeyDown={onKeyDown}
          />

          <div className="composer-toolbar">
            <div className="composer-left-tools">
              {voiceAvailable ? (
                <button
                  type="button"
                  className={`voice-chip voice-live${voiceState === "listening" ? " listening" : ""}`}
                  disabled={voiceState === "finalizing" || isComplete}
                  onClick={onVoiceToggle}
                  aria-pressed={voiceState === "listening"}
                  title={
                    voiceState === "listening"
                      ? "Click to stop and send speech"
                      : "Click to start speaking"
                  }
                >
                  <Mic size={15} />
                  <span>
                    {voiceState === "listening"
                      ? "Send voice"
                      : voiceState === "finalizing"
                        ? "Finalizing…"
                        : "Speak"}
                  </span>
                </button>
              ) : (
                <button
                  type="button"
                  className="voice-chip"
                  disabled
                  aria-describedby="voice-status"
                  title={
                    micBlocked
                      ? "Microphone permission was denied — type your reply instead"
                      : "Voice push-to-talk is unavailable right now"
                  }
                >
                  {micBlocked ? <MicOff size={15} /> : <Mic size={15} />}
                  <span>{micBlocked ? "Mic blocked" : "Voice"}</span>
                  {!micBlocked && <span className="soon-tag">Soon</span>}
                </button>
              )}
              <span id="voice-status" className="visually-hidden">
                {voiceAvailable
                  ? "Click Speak to talk with your voice partner."
                  : "You can debate by typing."}
              </span>
              {draft.length > 3000 && (
                <span className={`char-counter${remainingChars < 200 ? " low" : ""}`}>
                  {remainingChars} left
                </span>
              )}
            </div>

            {busy || voiceState === "responding" || digestSpeaking ? (
              <button
                type="button"
                className="stop-button"
                onClick={onStop}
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
            {activeMode === "live"
              ? "Live AI via Sarvam (audio & text processed) · Verify against book."
              : "Demo mode · Scripted replies · No credits used."}
          </small>
          <small className="kbd-hint">
            <kbd>Enter</kbd> send · <kbd>Shift</kbd>+<kbd>Enter</kbd> newline · <kbd>Esc</kbd> stop
          </small>
        </div>
      </div>
    </div>
  );
}
