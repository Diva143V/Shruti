import type {
  AmbientBedId,
  Book,
  BookEmotionMood,
  VoiceLanguageCode,
  VoiceSettings,
} from "@book-tale/shared";
import { FALLBACK_VOICE_SETTINGS, getActiveStorageUser, readStoredVoiceSettings } from "../api";

export interface SoundPrefs {
  ambienceEnabled: boolean;
  ambienceVolume: number; // 0..1
  sfxEnabled: boolean;
  sfxVolume: number; // 0..1
}

export const DEFAULT_SOUND_PREFS: SoundPrefs = {
  ambienceEnabled: false,
  ambienceVolume: 0.18,
  sfxEnabled: true,
  sfxVolume: 0.32,
};

const SOUND_PREFS_KEY = "book-tale.sound-prefs.v2";

function currentSoundPrefsKey(): string {
  const userId = getActiveStorageUser();
  return userId ? `${SOUND_PREFS_KEY}.u.${userId}` : SOUND_PREFS_KEY;
}

export const AMBIENT_LABELS: Record<AmbientBedId, string> = {
  none: "Silence",
  "library-warm": "Quiet library",
  "rain-monsoon": "Monsoon rain",
  "storm-wind": "Storm & wind",
  "forest-breeze": "Forest breeze",
  "ocean-waves": "Ocean waves",
  "hearth-fire": "Warm hearth",
  "tanpura-temple": "Quiet courtyard",
  "spacecraft-hum": "Spacecraft hum",
};

export const MOOD_LABELS: Record<BookEmotionMood, string> = {
  suspense: "Suspenseful",
  solemn: "Solemn",
  contemplative: "Contemplative",
  warm: "Warm",
  intimate: "Intimate",
  lively: "Lively",
  scholarly: "Scholarly",
  devotional: "Devotional",
};

function clamp01(value: unknown, fallback: number): number {
  if (typeof value !== "number" || !Number.isFinite(value)) return fallback;
  return Math.min(1, Math.max(0, value));
}

export function readSoundPrefs(): SoundPrefs {
  try {
    const raw = window.localStorage.getItem(currentSoundPrefsKey());
    if (!raw) return { ...DEFAULT_SOUND_PREFS };
    const parsed = JSON.parse(raw) as Partial<SoundPrefs>;
    return {
      ambienceEnabled:
        typeof parsed.ambienceEnabled === "boolean"
          ? parsed.ambienceEnabled
          : DEFAULT_SOUND_PREFS.ambienceEnabled,
      ambienceVolume: clamp01(parsed.ambienceVolume, DEFAULT_SOUND_PREFS.ambienceVolume),
      sfxEnabled:
        typeof parsed.sfxEnabled === "boolean"
          ? parsed.sfxEnabled
          : DEFAULT_SOUND_PREFS.sfxEnabled,
      sfxVolume: clamp01(parsed.sfxVolume, DEFAULT_SOUND_PREFS.sfxVolume),
    };
  } catch {
    return { ...DEFAULT_SOUND_PREFS };
  }
}

export function writeSoundPrefs(prefs: SoundPrefs): void {
  try {
    window.localStorage.setItem(currentSoundPrefsKey(), JSON.stringify(prefs));
  } catch {
    // ignore quota errors
  }
}

/**
 * Returns a book's signature VoiceSettings, automatically picking the matching
 * regional persona when the user selects an Indian language.
 */
export function buildBookSignatureVoice(
  book: Book,
  languageCode: VoiceLanguageCode = "en-IN",
  ttsModel: VoiceSettings["ttsModel"] = "bulbul:v4-flash"
): VoiceSettings {
  const profile = book.audioProfile;
  if (!profile) {
    return { ...FALLBACK_VOICE_SETTINGS, languageCode, ttsModel };
  }
  const regional = languageCode !== "en-IN" ? profile.regionalSpeakers?.[languageCode] : undefined;
  let speaker = regional ?? (ttsModel === "bulbul:v4-pro" ? profile.proSpeaker : undefined) ?? profile.speaker;
  if (ttsModel === "bulbul:v4-pro" && speaker === "sanchita_en_companion") {
    speaker = "aparna_en_companion";
  }
  if (ttsModel === "bulbul:v3") {
    speaker = "shubh";
  }
  return {
    ttsModel,
    speaker,
    languageCode,
    pace: 1.0,
    pitch: 0.0,
    loudness: 1.0,
    temperature: 0.6,
  };
}

export function isUsingBookSignatureVoice(book: Book, current: VoiceSettings): boolean {
  if (!book.audioProfile) return true;
  const sig = buildBookSignatureVoice(book, current.languageCode, current.ttsModel);
  return (
    current.speaker === sig.speaker &&
    Math.abs(current.pace - sig.pace) < 0.01 &&
    Math.abs(current.pitch - sig.pitch) < 0.01 &&
    Math.abs(current.loudness - sig.loudness) < 0.01 &&
    Math.abs(current.temperature - sig.temperature) < 0.01
  );
}

export function readBookVoice(book: Book): VoiceSettings {
  return readStoredVoiceSettings(book.id, buildBookSignatureVoice(book));
}
