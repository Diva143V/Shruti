import type { AmbientBedId, SfxCueId } from "@book-tale/shared";
import { detectActionCues } from "./cueEngine";

/**
 * Optional drop-in real CC0 audio file overrides (e.g. /audio/sfx/thunder.mp3).
 * Leave empty to use zero-cost, offline-safe procedural Web Audio synthesis.
 */
const SFX_FILE_OVERRIDES: Partial<Record<SfxCueId, string>> = {};

const ACTION_COOLDOWN_MS = 7_000;
const UI_CUES = new Set<SfxCueId>(["page-flip", "mic-start", "mic-end", "chime-complete"]);

class ImmersiveAudioEngine {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private ambienceGain: GainNode | null = null;
  private duckGain: GainNode | null = null;
  private sfxGain: GainNode | null = null;
  private activeBedId: AmbientBedId = "none";
  private activeBedStop: (() => void) | null = null;
  private noiseBuffer: AudioBuffer | null = null;
  private lastActionCueAt = 0;
  private scheduledTimers: number[] = [];
  private ambienceVolume = 0.25;
  private sfxVolume = 0.45;
  private ambienceEnabled = true;
  private sfxEnabled = true;
  private audioBufferCache = new Map<string, AudioBuffer>();

  private ensureContext(): AudioContext | null {
    if (typeof window === "undefined") return null;
    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return null;
    if (!this.ctx) {
      this.ctx = new AudioCtx();
      this.masterGain = this.ctx.createGain();
      this.masterGain.gain.value = 1;
      this.masterGain.connect(this.ctx.destination);

      this.duckGain = this.ctx.createGain();
      this.duckGain.gain.value = 1;
      this.duckGain.connect(this.masterGain);

      this.ambienceGain = this.ctx.createGain();
      this.ambienceGain.gain.value = this.ambienceEnabled ? this.ambienceVolume : 0;
      this.ambienceGain.connect(this.duckGain);

      this.sfxGain = this.ctx.createGain();
      this.sfxGain.gain.value = this.sfxEnabled ? this.sfxVolume : 0;
      this.sfxGain.connect(this.masterGain);
    }
    if (this.ctx.state === "suspended") {
      void this.ctx.resume().catch(() => {});
    }
    return this.ctx;
  }

  private getNoiseBuffer(ctx: AudioContext): AudioBuffer {
    if (this.noiseBuffer && this.noiseBuffer.sampleRate === ctx.sampleRate) {
      return this.noiseBuffer;
    }
    const len = ctx.sampleRate * 3;
    const buf = ctx.createBuffer(1, len, ctx.sampleRate);
    const data = buf.getChannelData(0);
    // Warm pink-ish noise
    let b0 = 0, b1 = 0, b2 = 0, b3 = 0, b4 = 0, b5 = 0, b6 = 0;
    for (let i = 0; i < len; i += 1) {
      const white = Math.random() * 2 - 1;
      b0 = 0.99886 * b0 + white * 0.0555179;
      b1 = 0.99332 * b1 + white * 0.0750759;
      b2 = 0.96900 * b2 + white * 0.1538520;
      b3 = 0.86650 * b3 + white * 0.3104856;
      b4 = 0.55000 * b4 + white * 0.5329522;
      b5 = -0.7616 * b5 - white * 0.0168980;
      data[i] = (b0 + b1 + b2 + b3 + b4 + b5 + b6 + white * 0.5362) * 0.04;
      b6 = white * 0.115926;
    }
    this.noiseBuffer = buf;
    return buf;
  }

  setPrefs(prefs: {
    ambienceEnabled: boolean;
    ambienceVolume: number;
    sfxEnabled: boolean;
    sfxVolume: number;
  }): void {
    this.ambienceEnabled = prefs.ambienceEnabled;
    this.ambienceVolume = prefs.ambienceVolume;
    this.sfxEnabled = prefs.sfxEnabled;
    this.sfxVolume = prefs.sfxVolume;
    if (this.ctx && this.ambienceGain) {
      const target = this.ambienceEnabled ? this.ambienceVolume : 0;
      this.ambienceGain.gain.setTargetAtTime(target, this.ctx.currentTime, 0.15);
    }
    if (this.ctx && this.sfxGain) {
      const target = this.sfxEnabled ? this.sfxVolume : 0;
      this.sfxGain.gain.setTargetAtTime(target, this.ctx.currentTime, 0.08);
    }
  }

  setDucking(ducked: boolean): void {
    if (!this.ctx || !this.duckGain) return;
    const now = this.ctx.currentTime;
    this.duckGain.gain.cancelScheduledValues(now);
    this.duckGain.gain.setTargetAtTime(ducked ? 0.35 : 1.0, now, ducked ? 0.12 : 0.35);
  }

  startAmbience(bedId: AmbientBedId): void {
    if (bedId === "none" || !this.ambienceEnabled) {
      this.stopAmbience();
      return;
    }
    if (this.activeBedId === bedId && this.activeBedStop) {
      const ctx = this.ensureContext();
      if (ctx && this.ambienceGain) {
        this.ambienceGain.gain.setTargetAtTime(this.ambienceVolume, ctx.currentTime, 0.25);
      }
      return;
    }
    this.stopAmbience();
    const ctx = this.ensureContext();
    if (!ctx || !this.ambienceGain) return;

    this.activeBedId = bedId;
    const bedGain = ctx.createGain();
    bedGain.gain.setValueAtTime(0.0001, ctx.currentTime);
    bedGain.gain.exponentialRampToValueAtTime(1, ctx.currentTime + 0.8);
    bedGain.connect(this.ambienceGain);

    const stopCallbacks: (() => void)[] = [];
    const addNoiseLayer = (
      type: BiquadFilterType,
      freq: number,
      q: number,
      gainVal: number,
      lfoFreq?: number,
      lfoDepth?: number
    ) => {
      const src = ctx.createBufferSource();
      src.buffer = this.getNoiseBuffer(ctx);
      src.loop = true;
      const filter = ctx.createBiquadFilter();
      filter.type = type;
      filter.frequency.value = freq;
      filter.Q.value = q;
      const g = ctx.createGain();
      g.gain.value = gainVal;
      if (lfoFreq && lfoDepth) {
        const lfo = ctx.createOscillator();
        const lfoG = ctx.createGain();
        lfo.frequency.value = lfoFreq;
        lfoG.gain.value = lfoDepth;
        lfo.connect(lfoG);
        lfoG.connect(filter.frequency);
        lfo.start();
        stopCallbacks.push(() => lfo.stop());
      }
      src.connect(filter);
      filter.connect(g);
      g.connect(bedGain);
      src.start();
      stopCallbacks.push(() => src.stop());
    };

    const addTone = (freq: number, type: OscillatorType, gainVal: number, detune = 0) => {
      const osc = ctx.createOscillator();
      osc.type = type;
      osc.frequency.value = freq;
      osc.detune.value = detune;
      const filter = ctx.createBiquadFilter();
      filter.type = "lowpass";
      filter.frequency.value = freq * 2.5;
      const g = ctx.createGain();
      g.gain.value = gainVal;
      osc.connect(filter);
      filter.connect(g);
      g.connect(bedGain);
      osc.start();
      stopCallbacks.push(() => osc.stop());
    };

    switch (bedId) {
      case "rain-monsoon":
        addNoiseLayer("bandpass", 1300, 0.7, 0.9, 0.12, 260);
        addNoiseLayer("lowpass", 320, 0.6, 0.45);
        break;
      case "storm-wind":
        addNoiseLayer("bandpass", 420, 1.8, 0.85, 0.09, 210);
        addNoiseLayer("lowpass", 180, 0.8, 0.7);
        break;
      case "forest-breeze":
        addNoiseLayer("bandpass", 950, 0.9, 0.55, 0.08, 320);
        addNoiseLayer("highpass", 2400, 0.7, 0.15, 0.17, 600);
        break;
      case "ocean-waves":
        addNoiseLayer("lowpass", 480, 0.7, 0.85, 0.11, 240);
        break;
      case "hearth-fire":
        addNoiseLayer("lowpass", 260, 0.6, 0.6);
        addNoiseLayer("bandpass", 1600, 1.5, 0.25, 2.3, 600);
        break;
      case "tanpura-temple":
        addTone(130.81, "sawtooth", 0.055, -3); // C3 Sa
        addTone(196.0, "triangle", 0.045, 2); // G3 Pa
        addTone(261.63, "sine", 0.04, 0); // C4 Sa
        addNoiseLayer("lowpass", 240, 0.5, 0.18);
        break;
      case "spacecraft-hum":
        addTone(65.41, "sine", 0.14);
        addTone(98.0, "triangle", 0.05);
        addNoiseLayer("bandpass", 260, 1.2, 0.35);
        break;
      case "library-warm":
      default:
        addNoiseLayer("lowpass", 360, 0.5, 0.38);
        break;
    }

    this.activeBedStop = () => {
      const now = ctx.currentTime;
      bedGain.gain.cancelScheduledValues(now);
      bedGain.gain.setTargetAtTime(0.0001, now, 0.18);
      window.setTimeout(() => {
        for (const fn of stopCallbacks) {
          try {
            fn();
          } catch {
            // ignore already stopped
          }
        }
        try {
          bedGain.disconnect();
        } catch {
          // ignore
        }
      }, 650);
    };
  }

  stopAmbience(): void {
    this.clearScheduledCues();
    if (this.activeBedStop) {
      const stop = this.activeBedStop;
      this.activeBedStop = null;
      stop();
    }
    this.activeBedId = "none";
  }

  clearScheduledCues(): void {
    for (const id of this.scheduledTimers) {
      window.clearTimeout(id);
    }
    this.scheduledTimers = [];
  }

  schedulePageCues(text: string, palette: SfxCueId[] | undefined, estimatedDurationMs: number): void {
    this.clearScheduledCues();
    if (!this.sfxEnabled || !text.trim()) return;
    const matches = detectActionCues(text, palette, 2);
    const safeDuration = Math.max(4_000, Math.min(estimatedDurationMs, 60_000));
    for (const match of matches) {
      const delayMs = Math.round(match.ratio * safeDuration);
      const timer = window.setTimeout(() => {
        this.playSfx(match.cueId);
      }, delayMs);
      this.scheduledTimers.push(timer);
    }
  }

  playSfx(cueId: SfxCueId): void {
    if (!this.sfxEnabled) return;
    const isUi = UI_CUES.has(cueId);
    const nowMs = Date.now();
    if (!isUi && nowMs - this.lastActionCueAt < ACTION_COOLDOWN_MS) return;
    if (!isUi) this.lastActionCueAt = nowMs;

    const ctx = this.ensureContext();
    if (!ctx || !this.sfxGain) return;

    const overrideUrl = SFX_FILE_OVERRIDES[cueId];
    if (overrideUrl) {
      void this.playFileOverride(ctx, overrideUrl);
      return;
    }

    this.playProceduralCue(ctx, this.sfxGain, cueId);
  }

  private async playFileOverride(ctx: AudioContext, url: string): Promise<void> {
    if (!this.sfxGain) return;
    let buf = this.audioBufferCache.get(url);
    if (!buf) {
      const res = await fetch(url);
      if (!res.ok) return;
      buf = await ctx.decodeAudioData(await res.arrayBuffer());
      this.audioBufferCache.set(url, buf);
    }
    const src = ctx.createBufferSource();
    src.buffer = buf;
    src.connect(this.sfxGain);
    src.start();
  }

  private playProceduralCue(ctx: AudioContext, out: AudioNode, cueId: SfxCueId): void {
    const now = ctx.currentTime;
    const playNoise = (
      type: BiquadFilterType,
      freq: number,
      duration: number,
      peak: number,
      q = 1
    ) => {
      const src = ctx.createBufferSource();
      src.buffer = this.getNoiseBuffer(ctx);
      const filter = ctx.createBiquadFilter();
      filter.type = type;
      filter.frequency.setValueAtTime(freq, now);
      filter.Q.value = q;
      const g = ctx.createGain();
      g.gain.setValueAtTime(0.0001, now);
      g.gain.exponentialRampToValueAtTime(peak, now + Math.min(0.08, duration * 0.2));
      g.gain.exponentialRampToValueAtTime(0.0001, now + duration);
      src.connect(filter);
      filter.connect(g);
      g.connect(out);
      src.start(now);
      src.stop(now + duration + 0.05);
    };

    const playTone = (
      freqStart: number,
      freqEnd: number,
      duration: number,
      peak: number,
      type: OscillatorType = "sine",
      delay = 0
    ) => {
      const osc = ctx.createOscillator();
      osc.type = type;
      osc.frequency.setValueAtTime(freqStart, now + delay);
      if (freqEnd !== freqStart) {
        osc.frequency.exponentialRampToValueAtTime(Math.max(20, freqEnd), now + delay + duration);
      }
      const g = ctx.createGain();
      g.gain.setValueAtTime(0.0001, now + delay);
      g.gain.exponentialRampToValueAtTime(peak, now + delay + 0.02);
      g.gain.exponentialRampToValueAtTime(0.0001, now + delay + duration);
      osc.connect(g);
      g.connect(out);
      osc.start(now + delay);
      osc.stop(now + delay + duration + 0.05);
    };

    switch (cueId) {
      case "page-flip":
        playNoise("bandpass", 2400, 0.14, 0.4, 1.4);
        break;
      case "thunder":
        playNoise("lowpass", 140, 2.2, 1.1, 0.8);
        playNoise("bandpass", 260, 1.1, 0.45, 0.6);
        break;
      case "rain-swell":
        playNoise("bandpass", 1500, 1.6, 0.55, 0.8);
        break;
      case "door-creak":
        playTone(210, 128, 0.55, 0.12, "sawtooth");
        break;
      case "knock":
        playTone(135, 65, 0.09, 0.35, "triangle", 0);
        playTone(145, 68, 0.09, 0.3, "triangle", 0.16);
        break;
      case "footsteps":
        playNoise("lowpass", 340, 0.08, 0.35);
        window.setTimeout(() => {
          const s = ctx.createBufferSource();
          s.buffer = this.getNoiseBuffer(ctx);
          const f = ctx.createBiquadFilter();
          f.type = "lowpass";
          f.frequency.value = 300;
          const g = ctx.createGain();
          const t = ctx.currentTime;
          g.gain.setValueAtTime(0.0001, t);
          g.gain.exponentialRampToValueAtTime(0.3, t + 0.015);
          g.gain.exponentialRampToValueAtTime(0.0001, t + 0.09);
          s.connect(f);
          f.connect(g);
          g.connect(out);
          s.start(t);
          s.stop(t + 0.12);
        }, 340);
        break;
      case "fire-crackle":
        playNoise("highpass", 1800, 0.12, 0.25, 2.0);
        break;
      case "wave-wash":
        playNoise("lowpass", 620, 1.8, 0.55, 0.6);
        break;
      case "temple-bell":
        playTone(528, 524, 2.1, 0.22, "sine");
        playTone(1056, 1048, 1.4, 0.08, "sine");
        break;
      case "conch-swell":
        playTone(196, 204, 1.9, 0.16, "sawtooth");
        playTone(392, 404, 1.7, 0.06, "triangle");
        break;
      case "war-drum":
        playTone(95, 48, 0.35, 0.45, "sine", 0);
        playTone(90, 44, 0.4, 0.35, "sine", 0.32);
        break;
      case "radio-ping":
        playTone(1180, 1180, 0.18, 0.14, "sine");
        break;
      case "wind-gust":
        playNoise("bandpass", 560, 1.5, 0.45, 1.5);
        break;
      case "chime-complete":
        playTone(523.25, 523.25, 0.7, 0.16, "sine", 0);
        playTone(659.25, 659.25, 0.85, 0.15, "sine", 0.16);
        playTone(783.99, 783.99, 1.1, 0.14, "sine", 0.32);
        break;
      case "mic-start":
        playTone(640, 880, 0.09, 0.1, "sine");
        break;
      case "mic-end":
        playTone(880, 620, 0.09, 0.1, "sine");
        break;
    }
  }
}

export const audioEngine = new ImmersiveAudioEngine();
