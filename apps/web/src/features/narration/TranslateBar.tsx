import { Languages, Loader2, Sparkles } from "lucide-react";
import type { TranslateMode, TranslateModel, VoiceLanguageCode } from "@book-tale/shared";
import { QUICK_PROMPTS } from "./sections";

export function TranslateBar({
  languages,
  targetLang,
  sourceLang,
  translateModel,
  translateMode,
  customPrompt,
  isSarvamTranslateLocked,
  translateBusy,
  pageLoading,
  hasSourceText,
  translateError,
  onTargetLangChange,
  onSourceLangChange,
  onModelChange,
  onModeChange,
  onCustomPromptChange,
  onSubmit,
}: {
  languages: Array<{ code: VoiceLanguageCode; label: string }>;
  targetLang: VoiceLanguageCode;
  sourceLang: VoiceLanguageCode | "auto";
  translateModel: TranslateModel;
  translateMode: TranslateMode;
  customPrompt: string;
  isSarvamTranslateLocked: boolean;
  translateBusy: boolean;
  pageLoading: boolean;
  hasSourceText: boolean;
  translateError: string;
  onTargetLangChange: (lang: VoiceLanguageCode) => void;
  onSourceLangChange: (lang: VoiceLanguageCode) => void;
  onModelChange: (model: TranslateModel) => void;
  onModeChange: (mode: TranslateMode) => void;
  onCustomPromptChange: (prompt: string) => void;
  onSubmit: (event: React.FormEvent) => void;
}) {
  return (
    <form className="translate-bar" onSubmit={onSubmit}>
      <div className="translate-bar-grid">
        <label className="translate-field">
          <span>Target language</span>
          <select
            value={targetLang}
            onChange={(event) => onTargetLangChange(event.target.value as VoiceLanguageCode)}
          >
            {languages.map((lang) => (
              <option key={lang.code} value={lang.code}>
                {lang.label}
              </option>
            ))}
          </select>
        </label>

        <label className="translate-field">
          <span>Model</span>
          <select
            value={translateModel}
            onChange={(event) => onModelChange(event.target.value as TranslateModel)}
          >
            <option value="mayura:v1">Mayura v1 (code-mixed &amp; colloquial)</option>
            <option value="sarvam-translate:v1">Sarvam Translate v1 (formal)</option>
          </select>
        </label>

        <label className="translate-field">
          <span>Style / mode</span>
          <select
            value={isSarvamTranslateLocked ? "formal" : translateMode}
            disabled={isSarvamTranslateLocked}
            onChange={(event) => onModeChange(event.target.value as TranslateMode)}
          >
            <option value="code-mixed">Code-mixed (e.g. Hinglish)</option>
            <option value="modern-colloquial">Modern colloquial</option>
            <option value="classic-colloquial">Classic colloquial</option>
            <option value="formal">Formal</option>
          </select>
        </label>

        <button
          type="submit"
          className="primary translate-submit-btn"
          disabled={translateBusy || pageLoading || !hasSourceText}
        >
          {translateBusy ? (
            <>
              <Loader2 size={15} className="spin" /> Transforming…
            </>
          ) : (
            <>
              <Languages size={15} /> Transform
            </>
          )}
        </button>
      </div>

      <div className="translate-prompt-row">
        {isSarvamTranslateLocked && (
          <label className="translate-field">
            <span>Source language</span>
            <select
              value={sourceLang === "auto" ? "en-IN" : sourceLang}
              onChange={(event) => onSourceLangChange(event.target.value as VoiceLanguageCode)}
            >
              {languages.map((lang) => (
                <option key={lang.code} value={lang.code}>
                  {lang.label}
                </option>
              ))}
            </select>
          </label>
        )}
        <div className="translate-prompt-input-wrap">
          <Sparkles size={14} className="translate-prompt-icon" aria-hidden="true" />
          <input
            type="text"
            maxLength={400}
            placeholder="Optional prompt — e.g. 'Rewrite in warm Hinglish for a college student' or 'Add Bulbul Pro emotion tags'"
            aria-label="Custom translation or narration prompt"
            value={customPrompt}
            onChange={(event) => onCustomPromptChange(event.target.value)}
          />
        </div>
        <div className="translate-chip-row">
          {QUICK_PROMPTS.map((chip) => (
            <button
              type="button"
              key={chip}
              className="translate-quick-chip"
              onClick={() => onCustomPromptChange(chip)}
            >
              {chip}
            </button>
          ))}
        </div>
      </div>

      {isSarvamTranslateLocked && (
        <small className="translate-note">
          <code>sarvam-translate:v1</code> uses formal mode only. Switch to <code>mayura:v1</code>{" "}
          or add a custom prompt for code-mixed output.
        </small>
      )}
      {translateError && (
        <p className="digest-error" role="alert">
          {translateError}
        </p>
      )}
    </form>
  );
}
