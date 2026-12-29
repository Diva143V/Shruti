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
    const timeout = window.setTimeout(() => done(), 150);
    const done = () => {
      window.clearTimeout(timeout);
      window.speechSynthesis.removeEventListener("voiceschanged", done);
      signal.removeEventListener("abort", done);
      resolve(window.speechSynthesis.getVoices());
    };
    window.speechSynthesis.addEventListener("voiceschanged", done);
    signal.addEventListener("abort", done, { once: true });
    if (signal.aborted || window.speechSynthesis.getVoices().length > 0) done();
  });
}

const retryableVoiceErrors = new Set<SpeechSynthesisErrorCode>([
  "network",
  "synthesis-unavailable",
  "synthesis-failed",
  "language-unavailable",
  "voice-unavailable",
]);

export async function speakInBrowser(
  text: string,
  signal: AbortSignal,
  voice: VoiceSettings,
  onStart: (durationMs?: number) => void,
  { preferLocalVoice = false } = {}
): Promise<void> {
  signal.throwIfAborted();
  if (!("speechSynthesis" in window) || !("SpeechSynthesisUtterance" in window)) {
    throw new Error("Browser narration is unavailable.");
  }
  const availableVoices = await resolveBrowserVoices(signal);
  signal.throwIfAborted();
  const localVoice = pickNaturalBrowserVoice(
    availableVoices.filter((candidate) => candidate.localService),
    voice.languageCode
  );
  const chosen = preferLocalVoice
    ? localVoice
    : pickNaturalBrowserVoice(availableVoices, voice.languageCode);

  // Retry only before speech starts, so users never hear the start of a passage twice.
  const outcome = await speak(chosen);
  if (outcome === "retry" && !signal.aborted) {
    await speak(chosen === localVoice ? null : localVoice, false);
  }

  function speak(selected: SpeechSynthesisVoice | null, retry = Boolean(selected)) {
    return new Promise<"done" | "retry">((resolve, reject) => {
      const speech = new SpeechSynthesisUtterance(text);
      let started = false;
      if (selected) speech.voice = selected;
      speech.lang = selected?.lang ?? voice.languageCode;
      speech.rate = voice.pace;
      speech.pitch = 1 + voice.pitch;
      speech.onstart = () => {
        started = true;
        onStart();
      };
      function cleanup() {
        signal.removeEventListener("abort", stop);
        speech.onstart = speech.onend = speech.onerror = null;
      }
      function stop() {
        cleanup();
        window.speechSynthesis.cancel();
        resolve("done");
      }
      signal.addEventListener("abort", stop, { once: true });
      speech.onend = () => {
        cleanup();
        resolve("done");
      };
      speech.onerror = (event) => {
        cleanup();
        if (retry && !preferLocalVoice && !started && retryableVoiceErrors.has(event.error)) {
          resolve("retry");
        }
        else reject(new Error("Unable to play browser narration."));
      };
      try {
        window.speechSynthesis.speak(speech);
      } catch (error) {
        cleanup();
        reject(error);
      }
    });
  }
}

export function startPageSound(text: string, book: Book, pace: number) {
  return (durationMs?: number) => {
    const words = text.trim().split(/\s+/).length;
    const estimate = (words * 60_000) / (145 * pace);
    audioEngine.schedulePageCues(text, book.audioProfile?.sfxPalette, durationMs ?? estimate);
  };
}
