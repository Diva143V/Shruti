import { ArrowRight, Languages, Loader2, Square, Volume2 } from "lucide-react";
import type { Book } from "@book-tale/shared";
import { SoundMixer } from "../../components/SoundMixer";
import type { KeyStatusState } from "../../components/VoiceSettingsPanel";

export function NarrationDock({
  book,
  voiceReady,
  keyStatusState,
  pageLoading,
  translateBusy,
  hasOriginalText,
  hasTranslatedText,
  passageReady,
  isNarrating,
  speechActiveKey,
  speechBusyKey,
  speechProgress,
  speechError,
  usingBookVoice,
  onNarrate,
  onResetBookVoice,
  onDebatePassage,
}: {
  book: Book;
  voiceReady: boolean;
  keyStatusState: KeyStatusState;
  pageLoading: boolean;
  translateBusy: boolean;
  hasOriginalText: boolean;
  hasTranslatedText: boolean;
  passageReady: boolean;
  isNarrating: boolean;
  speechActiveKey: string | null;
  speechBusyKey: string | null;
  speechProgress: { part: number; total: number } | null;
  speechError: { key: string; message: string } | null;
  usingBookVoice: boolean;
  onNarrate: (target: "original" | "translated") => void;
  onResetBookVoice: () => void;
  onDebatePassage: () => void;
}) {
  const originalActive = speechActiveKey === "original" || speechBusyKey === "original";
  const translatedActive = speechActiveKey === "translated" || speechBusyKey === "translated";

  return (
    <div className="composer-dock narration-dock">
      <div className="narration-dock-inner">
        <div className="narration-controls">
          <button
            type="button"
            className={`primary btn-sm${originalActive ? " narrating-active" : ""}`}
            disabled={!voiceReady || pageLoading || !hasOriginalText}
            title={
              voiceReady
                ? "Narrate the original passage"
                : "Enable live mode with a Sarvam API key to narrate"
            }
            onClick={() => onNarrate("original")}
          >
            {originalActive ? (
              <>
                <Square size={12} fill="currentColor" /> Stop Original
              </>
            ) : (
              <>
                <Volume2 size={15} /> Narrate Original
              </>
            )}
          </button>

          <button
            type="button"
            className={`outline btn-sm${translatedActive ? " narrating-active" : ""}`}
            disabled={!voiceReady || translateBusy || !hasTranslatedText}
            title={
              voiceReady
                ? "Narrate the translated passage"
                : "Enable live mode with a Sarvam API key to narrate"
            }
            onClick={() => onNarrate("translated")}
          >
            {translatedActive ? (
              <>
                <Square size={12} fill="currentColor" /> Stop Translated
              </>
            ) : (
              <>
                <Languages size={15} /> Narrate Translated
              </>
            )}
          </button>

          {isNarrating && (
            <span className="narration-status" role="status">
              {speechBusyKey !== null ? (
                <>
                  <Loader2 size={13} className="spin" /> Synthesizing audio…
                </>
              ) : speechProgress && speechProgress.total > 1 ? (
                `Playing part ${speechProgress.part} / ${speechProgress.total}`
              ) : (
                "Playing narration…"
              )}
            </span>
          )}
          {!voiceReady && (
            <span className="reader-jump-meta">Live Sarvam key required for narration.</span>
          )}
          {voiceReady && keyStatusState === "error" && (
            <span className="reader-jump-meta">
              Could not verify key status; narration will check on play.
            </span>
          )}
        </div>

        <div className="narration-dock-right">
          <SoundMixer
            book={book}
            placement="up"
            usingBookVoice={usingBookVoice}
            onResetBookVoice={onResetBookVoice}
          />
          <button
            type="button"
            className="ghost btn-sm"
            disabled={!passageReady}
            onClick={onDebatePassage}
          >
            Debate this passage <ArrowRight size={14} />
          </button>
        </div>
      </div>
      {speechError && (
        <p className="narration-error" role="alert">
          {speechError.message}
        </p>
      )}
    </div>
  );
}
