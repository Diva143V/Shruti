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

export function speakInBrowser(
  text: string,
  signal: AbortSignal,
  voice: VoiceSettings,
  onStart: (durationMs?: number) => void
): Promise<void> {
  signal.throwIfAborted();
  return new Promise((resolve, reject) => {
    if (!("speechSynthesis" in window) || !("SpeechSynthesisUtterance" in window)) {
      reject(new Error("Browser narration is unavailable."));
      return;
    }
    const speech = new SpeechSynthesisUtterance(text);
    speech.lang = voice.languageCode;
    speech.rate = voice.pace;
    speech.pitch = 1 + voice.pitch;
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
