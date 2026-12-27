import type { RefObject } from "react";
import { Bookmark, BookmarkCheck, Check, Copy, Loader2, Sparkles, X } from "lucide-react";
import type { RecapResponse } from "@book-tale/shared";
import { Modal } from "../../components/Modal";

export function RecapModal({
  bookTitle,
  userTurnCount,
  memoryEnabled,
  useMemory,
  exitAfterRecap,
  recapBusy,
  recapError,
  aiRecap,
  copiedRecap,
  recapNote,
  recapInputRef,
  onClose,
  onGenerate,
  onCopy,
  onRecapNoteChange,
  onSave,
  onExitWithoutSaving,
}: {
  bookTitle: string;
  userTurnCount: number;
  memoryEnabled: boolean;
  useMemory: boolean;
  exitAfterRecap: boolean;
  recapBusy: boolean;
  recapError: string;
  aiRecap: RecapResponse | null;
  copiedRecap: boolean;
  recapNote: string;
  recapInputRef: RefObject<HTMLTextAreaElement | null>;
  onClose: () => void;
  onGenerate: () => void;
  onCopy: () => void;
  onRecapNoteChange: (value: string) => void;
  onSave: () => void;
  onExitWithoutSaving: () => void;
}) {
  return (
    <Modal
      ariaLabelledBy="recap-dialog-title"
      backdropClassName="recap-backdrop"
      className="recap-modal"
      initialFocusRef={recapInputRef}
      onClose={onClose}
    >
      <button
        type="button"
        className="icon-button dialog-close"
        aria-label="Close recap"
        onClick={onClose}
      >
        <X size={18} />
      </button>
        <span className="eyebrow">
          <Bookmark size={12} /> Debate recap
        </span>
        <h2 id="recap-dialog-title">Recap &amp; save this debate</h2>
        <p>
          Keep your {userTurnCount}-turn debate on <strong>{bookTitle}</strong> in your journal
          {memoryEnabled && useMemory ? " and sync your stance to memory." : "."}
        </p>

        <div className="recap-ai-section">
          <div className="recap-ai-head">
            <button
              type="button"
              className="outline btn-sm"
              disabled={recapBusy || userTurnCount === 0}
              onClick={onGenerate}
            >
              {recapBusy ? <Loader2 size={14} className="spin" /> : <Sparkles size={14} />}
              {aiRecap ? "Regenerate AI recap" : "Generate AI recap"}
            </button>
            {aiRecap && (
              <button type="button" className="ghost btn-sm" onClick={onCopy}>
                {copiedRecap ? <Check size={14} /> : <Copy size={14} />}
                {copiedRecap ? "Copied" : "Copy recap"}
              </button>
            )}
          </div>
          {recapError && (
            <p className="digest-error" role="alert">
              {recapError}
            </p>
          )}
          {aiRecap && (
            <div className="recap-ai-grid">
              <div>
                <strong>Your position</strong>
                <p>{aiRecap.readerPosition}</p>
              </div>
              <div>
                <strong>Strongest counterargument</strong>
                <p>{aiRecap.strongestCounterargument}</p>
              </div>
              <div>
                <strong>Open question</strong>
                <p>{aiRecap.openQuestion}</p>
              </div>
            </div>
          )}
        </div>

        <label htmlFor="recap-note-input" className="recap-label">
          Personal takeaway <span>(optional)</span>
        </label>
        <textarea
          ref={recapInputRef}
          id="recap-note-input"
          name="recapNote"
          rows={3}
          placeholder="What shifted in your thinking, or what question is still open?"
          value={recapNote}
          onChange={(event) => onRecapNoteChange(event.target.value)}
        />
        <div className="recap-actions">
          <button type="button" className="primary" onClick={onSave}>
            <BookmarkCheck size={16} />
            {exitAfterRecap ? "Save & return to library" : "Save to journal"}
          </button>
          {exitAfterRecap && (
            <button type="button" className="ghost" onClick={onExitWithoutSaving}>
              Exit without saving
            </button>
          )}
        </div>
    </Modal>
  );
}
