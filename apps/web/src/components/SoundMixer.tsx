import { useEffect, useRef, useState } from "react";
import { RotateCcw, SlidersHorizontal, Sparkles, Volume2, VolumeX } from "lucide-react";
import type { Book } from "@book-tale/shared";
import { audioEngine } from "../audio/audioEngine";
import {
  AMBIENT_LABELS,
  MOOD_LABELS,
  readSoundPrefs,
  writeSoundPrefs,
  type SoundPrefs,
} from "../audio/soundPrefs";

export function SoundMixer({
  book,
  onResetBookVoice,
  usingBookVoice = true,
  placement = "down",
}: {
  book: Book;
  onResetBookVoice?: () => void;
  usingBookVoice?: boolean;
  placement?: "down" | "up";
}) {
  const [open, setOpen] = useState(false);
  const [prefs, setPrefs] = useState<SoundPrefs>(() => readSoundPrefs());
  const [lastTested, setLastTested] = useState<string>("");
  const testIndexRef = useRef(0);
  const wrapRef = useRef<HTMLDivElement>(null);
  const profile = book.audioProfile;
  const bed = profile?.ambience ?? "library-warm";

  useEffect(() => {
    audioEngine.setPrefs(prefs);
  }, [prefs]);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") setOpen(false);
    };
    const onPointerDown = (event: MouseEvent) => {
      if (wrapRef.current && !wrapRef.current.contains(event.target as Node)) {
        setOpen(false);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    window.addEventListener("mousedown", onPointerDown);
    return () => {
      window.removeEventListener("keydown", onKeyDown);
      window.removeEventListener("mousedown", onPointerDown);
    };
  }, [open]);

  function update(patch: Partial<SoundPrefs>) {
    setPrefs((prev) => {
      const next = { ...prev, ...patch };
      writeSoundPrefs(next);
      audioEngine.setPrefs(next);
      if (patch.ambienceEnabled === true && bed !== "none") {
        audioEngine.startAmbience(bed);
      } else if (patch.ambienceEnabled === false) {
        audioEngine.stopAmbience();
      }
      return next;
    });
  }

  function handleTestSfx() {
    const cues = profile?.sfxPalette?.filter((c) => c !== "page-flip") ?? [];
    const pool = cues.length ? cues : (["temple-bell"] as const);
    const cue = pool[testIndexRef.current % pool.length];
    testIndexRef.current = (testIndexRef.current + 1) % pool.length;
    setLastTested(cue.replace(/-/g, " "));
    audioEngine.playSfx(cue, { force: true });
  }

  return (
    <div className="sound-mixer-wrap" ref={wrapRef}>
      <button
        type="button"
        className={`outline btn-sm sound-mixer-trigger${prefs.ambienceEnabled || prefs.sfxEnabled ? " active" : ""}`}
        aria-expanded={open}
        onClick={() => setOpen((prev) => !prev)}
        title="Configure book ambience and action sound effects"
      >
        {prefs.ambienceEnabled || prefs.sfxEnabled ? (
          <Volume2 size={14} />
        ) : (
          <VolumeX size={14} />
        )}
        <span>Sound</span>
        {profile && (
          <span className="sound-mood-dot" aria-hidden="true">
            · {MOOD_LABELS[profile.mood]}
          </span>
        )}
      </button>

      {open && (
        <div
          className={`sound-mixer-popover${placement === "up" ? " up" : ""}`}
          role="dialog"
          aria-label="Book sound mixer"
        >
          <div className="sound-mixer-head">
            <span className="sound-mixer-title">
              <SlidersHorizontal size={12} /> {AMBIENT_LABELS[bed]}
            </span>
            {profile && (
              <span className="pill pill-muted pill-sm">{MOOD_LABELS[profile.mood]}</span>
            )}
          </div>

          {usingBookVoice && profile?.narratorLabel && (
            <small>Narrator · {profile.narratorLabel}</small>
          )}

          <label className="sound-mixer-row">
            <input
              type="checkbox"
              checked={prefs.ambienceEnabled}
              onChange={(event) => update({ ambienceEnabled: event.target.checked })}
            />
            <span>Ambience</span>
            <input
              type="range"
              min={0}
              max={0.6}
              step={0.02}
              aria-label="Ambience volume"
              value={prefs.ambienceVolume}
              disabled={!prefs.ambienceEnabled}
              onChange={(event) => update({ ambienceVolume: Number(event.target.value) })}
            />
          </label>

          <label className="sound-mixer-row">
            <input
              type="checkbox"
              checked={prefs.sfxEnabled}
              onChange={(event) => update({ sfxEnabled: event.target.checked })}
            />
            <span>Action SFX</span>
            <input
              type="range"
              min={0}
              max={0.9}
              step={0.05}
              aria-label="Action sound effects volume"
              value={prefs.sfxVolume}
              disabled={!prefs.sfxEnabled}
              onChange={(event) => update({ sfxVolume: Number(event.target.value) })}
            />
          </label>

          <div className="sound-mixer-actions">
            {bed !== "none" && (
              <button
                type="button"
                className="reader-link-btn"
                disabled={!prefs.ambienceEnabled}
                onClick={() => audioEngine.startAmbience(bed)}
              >
                Play ambience
              </button>
            )}
            <button
              type="button"
              className="reader-link-btn"
              disabled={!prefs.sfxEnabled}
              onClick={handleTestSfx}
              title="Audition the next sound effect in this book’s palette"
            >
              <Sparkles size={11} style={{ verticalAlign: "-1px", marginRight: 4 }} />
              {lastTested ? `Test SFX (${lastTested})` : "Test SFX"}
            </button>
            {onResetBookVoice && !usingBookVoice && (
              <button type="button" className="reader-link-btn" onClick={onResetBookVoice}>
                <RotateCcw size={11} style={{ verticalAlign: "-1px", marginRight: 4 }} />
                Book’s voice
              </button>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
