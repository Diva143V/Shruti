import type { SfxCueId } from "@book-tale/shared";
import type { AudioBufferCache } from "./bufferCache";
import { randRange } from "./presets";

export function playProceduralCue(
  ctx: AudioContext,
  out: AudioNode,
  cache: AudioBufferCache,
  cueId: SfxCueId
): void {
  const now = ctx.currentTime;
  const pitchVar = randRange(0.96, 1.04);
  const gainVar = randRange(0.9, 1.06);

  const playFilteredNoise = (opts: {
    buffer?: "pink" | "brown";
    type: BiquadFilterType;
    freqStart: number;
    freqEnd?: number;
    q?: number;
    duration: number;
    attack?: number;
    peak: number;
    delay?: number;
  }) => {
    const delay = opts.delay ?? 0;
    const t = now + delay;
    const src = ctx.createBufferSource();
    src.buffer =
      opts.buffer === "brown" ? cache.getBrownNoiseBuffer(ctx) : cache.getPinkNoiseBuffer(ctx);
    const filter = ctx.createBiquadFilter();
    filter.type = opts.type;
    filter.frequency.setValueAtTime(opts.freqStart * pitchVar, t);
    if (opts.freqEnd && opts.freqEnd !== opts.freqStart) {
      filter.frequency.exponentialRampToValueAtTime(
        Math.max(30, opts.freqEnd * pitchVar),
        t + opts.duration
      );
    }
    filter.Q.value = opts.q ?? 0.9;
    const g = ctx.createGain();
    const attack = Math.min(
      opts.attack ?? Math.min(0.08, opts.duration * 0.25),
      opts.duration * 0.5
    );
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(opts.peak * gainVar, t + attack);
    g.gain.exponentialRampToValueAtTime(0.0001, t + opts.duration);
    src.connect(filter);
    filter.connect(g);
    g.connect(out);
    src.start(t, randRange(0, 5), opts.duration + 0.08);
  };

  const playWarmTone = (opts: {
    freqStart: number;
    freqEnd?: number;
    duration: number;
    attack?: number;
    peak: number;
    type?: OscillatorType;
    delay?: number;
    lowpass?: number;
    vibratoHz?: number;
    vibratoDepth?: number;
  }) => {
    const delay = opts.delay ?? 0;
    const t = now + delay;
    const osc = ctx.createOscillator();
    osc.type = opts.type ?? "sine";
    osc.frequency.setValueAtTime(opts.freqStart * pitchVar, t);
    if (opts.freqEnd && opts.freqEnd !== opts.freqStart) {
      osc.frequency.exponentialRampToValueAtTime(
        Math.max(20, opts.freqEnd * pitchVar),
        t + opts.duration
      );
    }

    let dest: AudioNode = osc;
    if (opts.vibratoHz && opts.vibratoDepth) {
      const lfo = ctx.createOscillator();
      const lfoG = ctx.createGain();
      lfo.frequency.value = opts.vibratoHz;
      lfoG.gain.value = opts.vibratoDepth;
      lfo.connect(lfoG);
      lfoG.connect(osc.frequency);
      lfo.start(t);
      lfo.stop(t + opts.duration + 0.08);
    }

    if (opts.lowpass) {
      const lp = ctx.createBiquadFilter();
      lp.type = "lowpass";
      lp.frequency.value = opts.lowpass;
      lp.Q.value = 0.7;
      dest.connect(lp);
      dest = lp;
    }

    const g = ctx.createGain();
    const attack = Math.min(opts.attack ?? 0.03, opts.duration * 0.45);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(opts.peak * gainVar, t + attack);
    g.gain.exponentialRampToValueAtTime(0.0001, t + opts.duration);
    dest.connect(g);
    g.connect(out);
    osc.start(t);
    osc.stop(t + opts.duration + 0.08);
  };

  switch (cueId) {
    case "page-flip":
      playFilteredNoise({
        type: "bandpass",
        freqStart: 950,
        freqEnd: 1550,
        q: 0.9,
        duration: 0.14,
        attack: 0.035,
        peak: 0.22,
      });
      playFilteredNoise({
        type: "bandpass",
        freqStart: 1650,
        freqEnd: 1100,
        q: 1.1,
        duration: 0.12,
        attack: 0.03,
        peak: 0.12,
        delay: 0.06,
      });
      break;
    case "thunder":
      playFilteredNoise({
        buffer: "brown",
        type: "lowpass",
        freqStart: 190,
        freqEnd: 78,
        q: 0.7,
        duration: 3.1,
        attack: 0.22,
        peak: 0.68,
      });
      playFilteredNoise({
        buffer: "brown",
        type: "lowpass",
        freqStart: 135,
        freqEnd: 65,
        q: 0.6,
        duration: 2.3,
        attack: 0.35,
        peak: 0.42,
        delay: 0.75,
      });
      break;
    case "rain-swell":
      playFilteredNoise({
        type: "lowpass",
        freqStart: 900,
        freqEnd: 1850,
        q: 0.5,
        duration: 2.2,
        attack: 0.65,
        peak: 0.32,
      });
      break;
    case "door-creak":
      playFilteredNoise({
        type: "bandpass",
        freqStart: 380,
        freqEnd: 620,
        q: 4.5,
        duration: 0.48,
        attack: 0.09,
        peak: 0.24,
      });
      playWarmTone({
        freqStart: 165,
        freqEnd: 118,
        duration: 0.42,
        attack: 0.08,
        peak: 0.045,
        type: "triangle",
        lowpass: 340,
      });
      break;
    case "knock":
      for (let i = 0; i < 2; i += 1) {
        const d = i * 0.2;
        playWarmTone({
          freqStart: 125 - i * 8,
          freqEnd: 72,
          duration: 0.085,
          attack: 0.008,
          peak: 0.22 - i * 0.04,
          type: "triangle",
          lowpass: 280,
          delay: d,
        });
        playFilteredNoise({
          type: "bandpass",
          freqStart: 360,
          q: 2.2,
          duration: 0.055,
          attack: 0.005,
          peak: 0.16 - i * 0.03,
          delay: d,
        });
      }
      break;
    case "footsteps":
      for (let i = 0; i < 2; i += 1) {
        playFilteredNoise({
          buffer: "brown",
          type: "lowpass",
          freqStart: 270 - i * 25,
          q: 0.8,
          duration: 0.1,
          attack: 0.018,
          peak: 0.24 - i * 0.04,
          delay: i * 0.42,
        });
      }
      break;
    case "fire-crackle":
      playFilteredNoise({
        type: "bandpass",
        freqStart: 980,
        q: 2.0,
        duration: 0.045,
        attack: 0.006,
        peak: 0.13,
      });
      playFilteredNoise({
        type: "bandpass",
        freqStart: 1260,
        q: 2.2,
        duration: 0.038,
        attack: 0.006,
        peak: 0.1,
        delay: 0.11,
      });
      break;
    case "wave-wash":
      playFilteredNoise({
        buffer: "brown",
        type: "lowpass",
        freqStart: 310,
        freqEnd: 560,
        q: 0.55,
        duration: 2.5,
        attack: 0.85,
        peak: 0.36,
      });
      playFilteredNoise({
        type: "bandpass",
        freqStart: 850,
        freqEnd: 480,
        q: 0.6,
        duration: 2.2,
        attack: 0.75,
        peak: 0.1,
        delay: 0.35,
      });
      break;
    case "temple-bell":
      playWarmTone({ freqStart: 264, freqEnd: 263, duration: 3.1, attack: 0.018, peak: 0.14 });
      playWarmTone({ freqStart: 528, freqEnd: 525, duration: 2.6, attack: 0.012, peak: 0.11 });
      playWarmTone({ freqStart: 1058, freqEnd: 1051, duration: 1.7, attack: 0.01, peak: 0.045 });
      playWarmTone({ freqStart: 1457, freqEnd: 1446, duration: 1.1, attack: 0.008, peak: 0.022 });
      break;
    case "conch-swell":
      playWarmTone({
        freqStart: 192,
        freqEnd: 198,
        duration: 2.5,
        attack: 0.55,
        peak: 0.13,
        type: "triangle",
        lowpass: 620,
        vibratoHz: 4.4,
        vibratoDepth: 1.6,
      });
      playWarmTone({
        freqStart: 384,
        freqEnd: 396,
        duration: 2.3,
        attack: 0.65,
        peak: 0.045,
        type: "sine",
        vibratoHz: 4.4,
        vibratoDepth: 2.2,
      });
      playFilteredNoise({
        type: "bandpass",
        freqStart: 520,
        q: 1.5,
        duration: 2.1,
        attack: 0.5,
        peak: 0.055,
      });
      break;
    case "war-drum":
      for (let i = 0; i < 2; i += 1) {
        const d = i * 0.38;
        playWarmTone({
          freqStart: 88 - i * 5,
          freqEnd: 42,
          duration: 0.42,
          attack: 0.016,
          peak: 0.28 - i * 0.05,
          type: "sine",
          delay: d,
        });
        playFilteredNoise({
          buffer: "brown",
          type: "lowpass",
          freqStart: 220,
          q: 0.9,
          duration: 0.16,
          attack: 0.012,
          peak: 0.15 - i * 0.03,
          delay: d,
        });
      }
      break;
    case "radio-ping":
      playWarmTone({ freqStart: 920, duration: 0.24, attack: 0.03, peak: 0.085, type: "sine" });
      break;
    case "wind-gust":
      playFilteredNoise({
        type: "bandpass",
        freqStart: 320,
        freqEnd: 540,
        q: 0.95,
        duration: 2.1,
        attack: 0.65,
        peak: 0.28,
      });
      break;
    case "chime-complete":
      playWarmTone({ freqStart: 440.0, duration: 0.95, attack: 0.05, peak: 0.09, delay: 0 });
      playWarmTone({ freqStart: 554.37, duration: 1.05, attack: 0.05, peak: 0.085, delay: 0.18 });
      playWarmTone({ freqStart: 659.25, duration: 1.35, attack: 0.06, peak: 0.08, delay: 0.36 });
      break;
    case "mic-start":
      playWarmTone({ freqStart: 520, freqEnd: 680, duration: 0.09, attack: 0.015, peak: 0.055 });
      break;
    case "mic-end":
      playWarmTone({ freqStart: 680, freqEnd: 500, duration: 0.09, attack: 0.015, peak: 0.05 });
      break;
  }
}
