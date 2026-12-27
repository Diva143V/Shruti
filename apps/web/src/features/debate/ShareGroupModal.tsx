import { Check, Loader2, Share2, Users, X } from "lucide-react";
import { Modal } from "../../components/Modal";

export function ShareGroupModal({
  bookTitle,
  groupCode,
  shareArg,
  shareQuestion,
  shareError,
  shareStatus,
  shareBusy,
  onGroupCodeChange,
  onArgChange,
  onQuestionChange,
  onSubmit,
  onClose,
}: {
  bookTitle: string;
  groupCode: string;
  shareArg: string;
  shareQuestion: string;
  shareError: string;
  shareStatus: string;
  shareBusy: boolean;
  onGroupCodeChange: (value: string) => void;
  onArgChange: (value: string) => void;
  onQuestionChange: (value: string) => void;
  onSubmit: (event: React.FormEvent) => void;
  onClose: () => void;
}) {
  return (
    <Modal
      as="form"
      ariaLabelledBy="share-dialog-title"
      backdropClassName="recap-backdrop"
      className="recap-modal share-modal"
      onSubmit={onSubmit}
      onClose={onClose}
    >
      <button
        type="button"
        className="icon-button dialog-close"
        aria-label="Close share dialog"
        onClick={onClose}
      >
        <X size={18} />
      </button>
        <span className="eyebrow">
          <Users size={12} /> Reading group memory
        </span>
        <h2 id="share-dialog-title">Share a distilled argument</h2>
        <p>
          Propose one generalized objection from <strong>{bookTitle}</strong>. Personal chat logs
          are never shared, and items stay pending until approved.
        </p>
        <label htmlFor="share-group-code" className="recap-label">
          Group invite code
        </label>
        <input
          id="share-group-code"
          name="shareGroupCode"
          type="text"
          maxLength={128}
          placeholder="e.g. sunday-club"
          value={groupCode}
          onChange={(event) => onGroupCodeChange(event.target.value)}
        />
        <label htmlFor="share-argument" className="recap-label">
          Distilled argument <span>({shareArg.length}/280)</span>
        </label>
        <textarea
          id="share-argument"
          name="distilledArgument"
          rows={3}
          maxLength={280}
          placeholder="e.g. Algorithmic amplification spreads falsehoods faster than debate can answer them."
          value={shareArg}
          onChange={(event) => onArgChange(event.target.value)}
        />
        <label htmlFor="share-question" className="recap-label">
          Counter-question <span>(optional, {shareQuestion.length}/200)</span>
        </label>
        <input
          id="share-question"
          name="counterQuestion"
          type="text"
          maxLength={200}
          placeholder="When does amplification cross into direct harm?"
          value={shareQuestion}
          onChange={(event) => onQuestionChange(event.target.value)}
        />
        {shareError && (
          <p className="digest-error" role="alert">
            {shareError}
          </p>
        )}
        {shareStatus && (
          <p className="inline-status-note" role="status">
            <Check size={14} /> {shareStatus}
          </p>
        )}
        <div className="recap-actions">
          <button type="submit" className="primary" disabled={shareBusy}>
            {shareBusy ? <Loader2 size={15} className="spin" /> : <Share2 size={15} />}
            Nominate for group
          </button>
          <button type="button" className="ghost" onClick={onClose}>
            Close
          </button>
        </div>
    </Modal>
  );
}
