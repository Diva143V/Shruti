import { Headphones, Pause, Play, X } from "lucide-react";
import type { DigestResponse } from "@book-tale/shared";

export function DigestCard({
  digest,
  spokenDigest,
  digestError,
  voiceReady,
  digestSpeaking,
  onPlay,
  onPauseAndPushBack,
  onClose,
}: {
  digest: DigestResponse | null;
  spokenDigest: string | null;
  digestError: string;
  voiceReady: boolean;
  digestSpeaking: boolean;
  onPlay: () => void;
  onPauseAndPushBack: () => void;
  onClose: () => void;
}) {
  if (!digest && !digestError) return null;
  return (
    <section className="digest-card" aria-label="Book briefing">
      <div className="digest-card-head">
        <span className="eyebrow">
          <Headphones size={12} /> 60-second briefing
          {digest?.cached && spokenDigest === null && (
            <span className="pill pill-muted pill-sm">Cached</span>
          )}
        </span>
        <div className="digest-actions">
          {digest && voiceReady && !digestSpeaking && (
            <button type="button" className="outline btn-sm" onClick={onPlay}>
              <Play size={13} /> Listen
            </button>
          )}
          {digestSpeaking && (
            <button type="button" className="primary btn-sm" onClick={onPauseAndPushBack}>
              <Pause size={13} /> Pause &amp; Push Back
            </button>
          )}
          <button
            type="button"
            className="icon-button"
            aria-label="Close briefing"
            onClick={onClose}
          >
            <X size={15} />
          </button>
        </div>
      </div>
      {digestError ? (
        <p className="digest-error" role="alert">
          {digestError}
        </p>
      ) : (
        digest && <p className="digest-script">{spokenDigest ?? digest.script}</p>
      )}
    </section>
  );
}
