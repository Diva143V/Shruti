import { useCallback, useEffect, useRef, useState } from "react";

export interface FluteNote {
  /** MIDI note number (e.g. 60 = C4, 72 = C5) or null for a gentle rest */
  midi: number | null;
  /** Duration in seconds */
  duration: number;
}

/**
 * Serene Rāga Bhūpālī (C-D-E-G-A) bansuri phrases per landing chapter.
 */
export const FLUTE_CHAPTER_PHRASES = {
  cover: [
    { midi: 64, duration: 1.1 },
    { midi: 67, duration: 1.2 },
    { midi: 69, duration: 1.5 },
    { midi: 67, duration: 1.0 },
    { midi: 64, duration: 1.6 },
    { midi: null, duration: 0.9 },
  ],
  "open-book": [
    { midi: 67, duration: 1.0 },
    { midi: 69, duration: 1.1 },
    { midi: 72, duration: 1.6 },
    { midi: 69, duration: 1.1 },
    { midi: 67, duration: 1.5 },
    { midi: null, duration: 0.8 },
  ],
  voices: [
    { midi: 72, duration: 1.2 },
    { midi: 74, duration: 1.1 },
    { midi: 76, duration: 1.5 },
    { midi: 74, duration: 0.9 },
    { midi: 72, duration: 1.3 },
    { midi: 69, duration: 1.4 },
    { midi: null, duration: 0.8 },
  ],
  "how-it-works": [
    { midi: 69, duration: 1.1 },
    { midi: 72, duration: 1.2 },
    { midi: 69, duration: 1.0 },
    { midi: 67, duration: 1.2 },
    { midi: 64, duration: 1.6 },
    { midi: null, duration: 0.9 },
  ],
  "your-turn": [
    { midi: 64, duration: 1.0 },
    { midi: 62, duration: 1.1 },
    { midi: 60, duration: 1.9 },
    { midi: 67, duration: 1.2 },
    { midi: 60, duration: 2.0 },
    { midi: null, duration: 1.0 },
  ],
} satisfies Record<string, readonly FluteNote[]>;

export function midiToFrequency(midi: number): number {
  return 440 * 2 ** ((midi - 69) / 12);
}

export function getFlutePhrase(chapter: string): readonly FluteNote[] {
  return Object.hasOwn(FLUTE_CHAPTER_PHRASES, chapter)
    ? FLUTE_CHAPTER_PHRASES[chapter as keyof typeof FLUTE_CHAPTER_PHRASES]
    : FLUTE_CHAPTER_PHRASES.cover;
}

export function useLandingFluteMusic({ chapter }: { chapter: string }) {
  const [playing, setPlaying] = useState(false);

  const ctxRef = useRef<AudioContext | null>(null);
  const masterRef = useRef<GainNode | null>(null);
  const busRef = useRef<GainNode | null>(null);
  const droneOscsRef = useRef<OscillatorNode[]>([]);
  const timerRef = useRef<number | undefined>(undefined);
  const chapterRef = useRef(chapter);
  const noteIdxRef = useRef(0);
  const wantsPlayback = useRef(false);
  // Each start or stop invalidates earlier async resume and suspend work.
  const playbackVersion = useRef(0);

  chapterRef.current = chapter;

  const stopEngine = useCallback(() => {
    wantsPlayback.current = false;
    const version = ++playbackVersion.current;
    setPlaying(false);
    if (timerRef.current !== undefined) {
      window.clearTimeout(timerRef.current);
      timerRef.current = undefined;
    }
    const ctx = ctxRef.current;
    const master = masterRef.current;
    if (ctx && master) {
      const now = ctx.currentTime;
      master.gain.cancelScheduledValues(now);
      master.gain.setValueAtTime(master.gain.value, now);
      master.gain.linearRampToValueAtTime(0.0001, now + 0.35);
      const oldOscs = droneOscsRef.current;
      droneOscsRef.current = [];
      window.setTimeout(() => {
        for (const osc of oldOscs) {
          try {
            osc.stop();
          } catch {
            // already stopped
          }
        }
        if (playbackVersion.current === version && ctx.state === "running") {
          void ctx.suspend().catch(() => {});
        }
      }, 400);
    }
  }, []);

  const playFluteNote = useCallback(
    (ctx: AudioContext, dest: AudioNode, midi: number, dur: number) => {
      const freq = midiToFrequency(midi);
      const now = ctx.currentTime;

      // Warm bansuri fundamental + gentle 2nd harmonic
      const osc1 = ctx.createOscillator();
      osc1.type = "sine";
      osc1.frequency.setValueAtTime(freq * 0.992, now);
      osc1.frequency.exponentialRampToValueAtTime(freq, now + 0.09);

      const osc2 = ctx.createOscillator();
      osc2.type = "triangle";
      osc2.frequency.setValueAtTime(freq * 2, now);

      const h2Gain = ctx.createGain();
      h2Gain.gain.setValueAtTime(0.09, now);

      // Expressive vibrato ramping in after attack
      const lfo = ctx.createOscillator();
      lfo.frequency.setValueAtTime(4.5, now);
      const lfoGain = ctx.createGain();
      lfoGain.gain.setValueAtTime(0, now);
      lfoGain.gain.linearRampToValueAtTime(freq * 0.006, now + 0.35);
      lfo.connect(lfoGain);
      lfoGain.connect(osc1.frequency);

      // Low-pass filter for mellow wooden flute timbre
      const filter = ctx.createBiquadFilter();
      filter.type = "lowpass";
      filter.frequency.setValueAtTime(Math.min(2600, freq * 3.4), now);
      filter.Q.setValueAtTime(0.8, now);

      const env = ctx.createGain();
      env.gain.setValueAtTime(0.0001, now);
      env.gain.linearRampToValueAtTime(0.11, now + 0.14);
      env.gain.setValueAtTime(0.095, now + Math.max(0.2, dur - 0.32));
      env.gain.exponentialRampToValueAtTime(0.0001, now + dur + 0.08);

      osc1.connect(filter);
      osc2.connect(h2Gain);
      h2Gain.connect(filter);
      filter.connect(env);
      env.connect(dest);

      osc1.start(now);
      osc2.start(now);
      lfo.start(now);
      const stopAt = now + dur + 0.12;
      osc1.stop(stopAt);
      osc2.stop(stopAt);
      lfo.stop(stopAt);
    },
    []
  );

  const scheduleNextNote = useCallback(() => {
    if (!wantsPlayback.current) return;
    const ctx = ctxRef.current;
    const bus = busRef.current;
    if (!ctx || !bus) return;

    const phrase = getFlutePhrase(chapterRef.current);
    const note = phrase[noteIdxRef.current % phrase.length];
    noteIdxRef.current = (noteIdxRef.current + 1) % phrase.length;

    if (note.midi !== null) {
      playFluteNote(ctx, bus, note.midi, note.duration);
    }

    timerRef.current = window.setTimeout(() => {
      scheduleNextNote();
    }, note.duration * 1000);
  }, [playFluteNote]);

  const startEngine = useCallback(async (version: number) => {
    const AudioCtx = window.AudioContext ??
      (window as Window & { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) throw new Error("Web Audio is unavailable.");

    if (!ctxRef.current) {
      const ctx = new AudioCtx();
      const master = ctx.createGain();
      master.gain.setValueAtTime(0.0001, ctx.currentTime);
      master.connect(ctx.destination);

      // Gentle echo/reverb bus for acoustic warmth
      const bus = ctx.createGain();
      const delay = ctx.createDelay(1.0);
      delay.delayTime.setValueAtTime(0.36, ctx.currentTime);
      const feedback = ctx.createGain();
      feedback.gain.setValueAtTime(0.28, ctx.currentTime);
      const echoFilter = ctx.createBiquadFilter();
      echoFilter.type = "lowpass";
      echoFilter.frequency.setValueAtTime(1400, ctx.currentTime);

      bus.connect(master);
      bus.connect(delay);
      delay.connect(echoFilter);
      echoFilter.connect(feedback);
      feedback.connect(delay);
      echoFilter.connect(master);

      ctxRef.current = ctx;
      masterRef.current = master;
      busRef.current = bus;
    }

    const ctx = ctxRef.current;
    const master = masterRef.current!;
    await ctx.resume();
    if (playbackVersion.current !== version || document.hidden) {
      if (!wantsPlayback.current && ctx.state === "running") {
        void ctx.suspend().catch(() => {});
      }
      return;
    }

    // Soft tanpura-like drone (C3 + G3)
    if (droneOscsRef.current.length === 0) {
      const droneGain = ctx.createGain();
      droneGain.gain.setValueAtTime(0.022, ctx.currentTime);
      const droneFilter = ctx.createBiquadFilter();
      droneFilter.type = "lowpass";
      droneFilter.frequency.setValueAtTime(420, ctx.currentTime);
      droneGain.connect(droneFilter);
      droneFilter.connect(master);

      for (const midi of [48, 55]) {
        const osc = ctx.createOscillator();
        osc.type = "sine";
        osc.frequency.setValueAtTime(midiToFrequency(midi), ctx.currentTime);
        osc.connect(droneGain);
        osc.start();
        droneOscsRef.current.push(osc);
      }
    }

    setPlaying(true);
    noteIdxRef.current = 0;

    const now = ctx.currentTime;
    master.gain.cancelScheduledValues(now);
    master.gain.setValueAtTime(Math.max(0.0001, master.gain.value), now);
    master.gain.linearRampToValueAtTime(0.75, now + 0.6);

    if (timerRef.current !== undefined) {
      window.clearTimeout(timerRef.current);
    }
    scheduleNextNote();
  }, [scheduleNextNote]);

  const toggle = useCallback(() => {
    if (wantsPlayback.current) {
      stopEngine();
    } else if (!document.hidden) {
      wantsPlayback.current = true;
      const version = ++playbackVersion.current;
      void startEngine(version).catch(() => {
        if (playbackVersion.current === version) stopEngine();
      });
    }
  }, [startEngine, stopEngine]);

  useEffect(() => {
    const onVisibility = () => {
      if (document.hidden && wantsPlayback.current) stopEngine();
    };
    document.addEventListener("visibilitychange", onVisibility);
    return () => {
      document.removeEventListener("visibilitychange", onVisibility);
      stopEngine();
      const ctx = ctxRef.current;
      ctxRef.current = null;
      if (ctx) void ctx.close().catch(() => {});
    };
  }, [stopEngine]);

  return {
    playing,
    toggle,
  };
}
