import type { Book, VoiceSettings } from "@book-tale/shared";
import { audioEngine } from "../../audio/audioEngine";

export function playChunk(
  chunk: string,
  signal: AbortSignal,
  onStart: (durationMs?: number) => void
): Promise<void> {
  signal.throwIfAborted();
  const binary = window.atob(chunk);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) bytes[i] = binary.charCodeAt(i);
  const url = URL.createObjectURL(new Blob([bytes], { type: "audio/mpeg" }));
  const audio = new Audio(url);
  return new Promise((resolve, reject) => {
    function started() {
      audio.removeEventListener("playing", started);
      onStart(Number.isFinite(audio.duration) ? audio.duration * 1_000 : undefined);
    }
    function finish(error?: unknown) {
      signal.removeEventListener("abort", stop);
      audio.removeEventListener("playing", started);
      audio.onended = audio.onerror = null;
      URL.revokeObjectURL(url);
      if (error) reject(error);
      else resolve();
    }
    function stop() {
      audio.pause();
      finish();
    }
    signal.addEventListener("abort", stop, { once: true });
    audio.addEventListener("playing", started);
    audio.onended = () => finish();
    audio.onerror = () => finish(new Error("Unable to play audio."));
    void audio.play().catch(finish);
  });
}

const NATURAL_VOICE_RE =
  /natural|neural|online|google|enhanced|premium|samantha|ava|neerja|swara|aria|jenny|sonia|libby/i;
const ROBOTIC_VOICE_RE =
  /espeak|festival|mbrola|microsoft david|microsoft zira|microsoft mark|microsoft ravi|microsoft heera/i;

export function pickNaturalBrowserVoice(
  voices: readonly SpeechSynthesisVoice[],
  languageCode: string
): SpeechSynthesisVoice | null {
  if (!voices.length) return null;
  const targetLang = languageCode.toLowerCase();
  const baseLang = targetLang.split("-")[0];

  let best: SpeechSynthesisVoice | null = null;
  let bestScore = -1_000;

  for (const voice of voices) {
    const lang = voice.lang.toLowerCase();
    const name = voice.name;
    let score = 0;

    if (lang === targetLang) score += 35;
    else if (lang.startsWith(`${baseLang}-`) || lang === baseLang) score += 20;
    else if (baseLang === "en" && lang.startsWith("en")) score += 10;
    else continue;

    if (NATURAL_VOICE_RE.test(name)) score += 60;
    if (!voice.localService) score += 15; // cloud neural voices sound much warmer
    if (ROBOTIC_VOICE_RE.test(name)) score -= 80;
    if (voice.default) score += 5;

    if (score > bestScore) {
      bestScore = score;
      best = voice;
    }
  }
  return best;
}

async function resolveBrowserVoices(signal: AbortSignal): Promise<SpeechSynthesisVoice[]> {
  const existing = window.speechSynthesis.getVoices();
  if (existing.length > 0) return existing;
  return new Promise((resolve) => {
    let settled = false;
    const done = () => {
      if (settled) return;
      settled = true;
      window.speechSynthesis.removeEventListener("voiceschanged", done);
      signal.removeEventListener("abort", done);
      resolve(window.speechSynthesis.getVoices());
    };
    window.speechSynthesis.addEventListener("voiceschanged", done);
    signal.addEventListener("abort", done, { once: true });
    window.setTimeout(done, 150);
  });
}

export async function speakInBrowser(
  text: string,
  signal: AbortSignal,
  voice: VoiceSettings,
  onStart: (durationMs?: number) => void
): Promise<void> {
  signal.throwIfAborted();
  if (!("speechSynthesis" in window) || !("SpeechSynthesisUtterance" in window)) {
    throw new Error("Browser narration is unavailable.");
  }
  const availableVoices = await resolveBrowserVoices(signal);
  signal.throwIfAborted();

  return new Promise((resolve, reject) => {
    const speech = new SpeechSynthesisUtterance(text);
    const chosen = pickNaturalBrowserVoice(availableVoices, voice.languageCode);
    if (chosen) {
      speech.voice = chosen;
      speech.lang = chosen.lang;
    } else {
      speech.lang = voice.languageCode;
    }
    speech.rate = Math.max(0.85, Math.min(1.15, voice.pace || 0.96));
    speech.pitch = Math.max(0.85, Math.min(1.15, 1 + (voice.pitch || 0) * 0.4));
    speech.onstart = () => onStart();
    function finish(error?: unknown) {
      signal.removeEventListener("abort", stop);
      speech.onstart = speech.onend = speech.onerror = null;
      if (error) reject(error);
      else resolve();
    }
    function stop() {
      finish();
      window.speechSynthesis.cancel();
    }
    signal.addEventListener("abort", stop, { once: true });
    speech.onend = () => finish();
    speech.onerror = () => finish(new Error("Unable to play browser narration."));
    window.speechSynthesis.speak(speech);
  });
}

export function startPageSound(text: string, book: Book, pace: number) {
  return (durationMs?: number) => {
    const words = text.trim().split(/\s+/).length;
    const estimate = (words * 60_000) / (145 * pace);
    audioEngine.schedulePageCues(text, book.audioProfile?.sfxPalette, durationMs ?? estimate);
  };
}
