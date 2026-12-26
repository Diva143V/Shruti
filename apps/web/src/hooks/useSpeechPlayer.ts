import { useCallback, useEffect, useRef, useState } from "react";
import { chunkText, type BookEmotionMood, type VoiceSettings } from "@book-tale/shared";
import { speakMessage } from "../api";

interface PlaybackOptions {
  maxChunkChars?: number;
  mood?: BookEmotionMood;
  onBeforePlay?: () => void;
  onPartStart?: (text: string, durationMs?: number) => void;
}

export interface SpeechPlayerState {
  activeKey: string | null;
  busyKey: string | null;
  progress: { part: number; total: number } | null;
  error: { key: string; message: string } | null;
  play: (
    key: string,
    text: string,
    voice: VoiceSettings,
    options?: PlaybackOptions
  ) => Promise<void>;
  stop: () => void;
  clearError: () => void;
}

export function useSpeechPlayer(): SpeechPlayerState {
  const [activeKey, setActiveKey] = useState<string | null>(null);
  const [busyKey, setBusyKey] = useState<string | null>(null);
  const [progress, setProgress] = useState<{ part: number; total: number } | null>(null);
  const [error, setError] = useState<{ key: string; message: string } | null>(null);

  const audioRef = useRef<HTMLAudioElement | null>(null);
  const urlRef = useRef<string | null>(null);
  const abortRef = useRef<AbortController | null>(null);

  const stop = useCallback(() => {
    abortRef.current?.abort();
    abortRef.current = null;
    if (audioRef.current) {
      audioRef.current.pause();
      audioRef.current = null;
    }
    if (urlRef.current) {
      URL.revokeObjectURL(urlRef.current);
      urlRef.current = null;
    }
    setBusyKey(null);
    setActiveKey(null);
    setProgress(null);
  }, []);

  const clearError = useCallback(() => setError(null), []);

  useEffect(() => stop, [stop]);

  const play = useCallback(
    async (
      key: string,
      text: string,
      voice: VoiceSettings,
      options?: PlaybackOptions
    ) => {
      if (activeKey === key || busyKey === key) {
        stop();
        return;
      }
      const trimmed = text.trim();
      if (!trimmed) return;

      options?.onBeforePlay?.();
      stop();
      setError(null);
      setBusyKey(key);

      const parts = chunkText(trimmed, options?.maxChunkChars ?? 1800);
      if (!parts.length) {
        stop();
        return;
      }

      const abort = new AbortController();
      abortRef.current = abort;

      try {
        for (let partIdx = 0; partIdx < parts.length; partIdx += 1) {
          if (abort.signal.aborted) break;
          setProgress({ part: partIdx + 1, total: parts.length });
          const { chunks } = await speakMessage(parts[partIdx], voice, abort.signal, options?.mood);
          if (abort.signal.aborted) break;
          if (!chunks.length) {
            throw new Error("No audio returned.");
          }
          setBusyKey(null);
          setActiveKey(key);

          for (const [index, b64] of chunks.entries()) {
            if (abort.signal.aborted) break;
            const binary = window.atob(b64);
            const bytes = new Uint8Array(binary.length);
            for (let i = 0; i < binary.length; i += 1) bytes[i] = binary.charCodeAt(i);
            const blob = new Blob([bytes], { type: "audio/mpeg" });
            const url = URL.createObjectURL(blob);
            urlRef.current = url;

            await new Promise<void>((resolve, reject) => {
              const audio = new Audio(url);
              audioRef.current = audio;
              if (index === 0 && options?.onPartStart) {
                audio.addEventListener("playing", () => {
                  if (abort.signal.aborted) return;
                  const duration = chunks.length === 1 && Number.isFinite(audio.duration)
                    ? audio.duration * 1_000
                    : undefined;
                  options.onPartStart?.(parts[partIdx], duration);
                }, { once: true });
              }
              const onAbort = () => {
                audio.pause();
                resolve();
              };
              abort.signal.addEventListener("abort", onAbort, { once: true });
              audio.onended = () => {
                abort.signal.removeEventListener("abort", onAbort);
                resolve();
              };
              audio.onerror = () => {
                abort.signal.removeEventListener("abort", onAbort);
                reject(new Error("Could not play narration audio."));
              };
              void audio.play().catch((playErr) => {
                abort.signal.removeEventListener("abort", onAbort);
                reject(playErr);
              });
            });

            if (urlRef.current === url) {
              URL.revokeObjectURL(url);
              urlRef.current = null;
            }
            if (abortRef.current === abort) audioRef.current = null;
          }
        }
        if (abortRef.current === abort) {
          stop();
        }
      } catch (err) {
        if (abort.signal.aborted) return;
        stop();
        setError({
          key,
          message: err instanceof Error ? err.message : "Could not narrate this text.",
        });
      }
    },
    [activeKey, busyKey, stop]
  );

  return { activeKey, busyKey, progress, error, play, stop, clearError };
}
