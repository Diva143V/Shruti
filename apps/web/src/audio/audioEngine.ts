import type { AmbientBedId, SfxCueId } from "@book-tale/shared";
import { detectActionCues } from "./cueEngine";

const AMBIENCE_RECORDINGS: Record<Exclude<AmbientBedId, "none">, string> = {
  "library-warm": "paper-room",
  "hearth-fire": "hearth",
  "rain-monsoon": "rain",
  "storm-wind": "storm",
  "forest-breeze": "forest",
  "ocean-waves": "water",
  "tanpura-temple": "courtyard",
  "spacecraft-hum": "machinery",
};

const RECORDED_CUES = new Set<SfxCueId>([
  "page-flip", "knock", "rain-swell", "wave-wash", "wind-gust", "fire-crackle",
  "door-creak", "footsteps", "temple-bell", "conch-swell", "war-drum", "thunder",
]);

// Tuned for comfortable continuous listening: generous spacing so cues feel atmospheric, never busy.
const GLOBAL_ACTION_COOLDOWN_MS = 14_000;
const PER_CUE_COOLDOWN_MS = 45_000;
const MIN_SCHEDULED_GAP_MS = 16_000;
const UI_CUES = new Set<SfxCueId>(["page-flip", "mic-start", "mic-end", "chime-complete"]);

function randRange(min: number, max: number): number {
  return min + Math.random() * (max - min);
}

class ImmersiveAudioEngine {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private masterCompressor: DynamicsCompressorNode | null = null;
  private ambienceGain: GainNode | null = null;
  private ambienceToneFilter: BiquadFilterNode | null = null;
  private ambienceVoiceCarve: BiquadFilterNode | null = null;
  private duckGain: GainNode | null = null;
  private sfxDuckGain: GainNode | null = null;
  private sfxGain: GainNode | null = null;
  private activeBedId: AmbientBedId = "none";
  private activeBedStop: (() => void) | null = null;
  private noiseBuffer: AudioBuffer | null = null;
  private brownNoiseBuffer: AudioBuffer | null = null;
  private lastActionCueAt = 0;
  private lastCueAt = new Map<SfxCueId, number>();
  private scheduledTimers: number[] = [];
  private cueRevision = 0;
  private ambienceVolume = 0.18;
  private sfxVolume = 0.32;
  private ambienceEnabled = false;
  private sfxEnabled = true;
  private audioBufferCache = new Map<string, Promise<AudioBuffer>>();

  private ensureContext(): AudioContext | null {
    if (typeof window === "undefined") return null;
    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return null;
    if (!this.ctx) {
      const ctx = new AudioCtx();
      this.ctx = ctx;

      // Gentle master highpass removes tiring sub-bass headphone rumble.
      const subGuard = ctx.createBiquadFilter();
      subGuard.type = "highpass";
      subGuard.frequency.value = 52;
      subGuard.Q.value = 0.7;

      // Gentle master compressor/limiter prevents sudden loud peaks or clipping.
      const comp = ctx.createDynamicsCompressor();
      comp.threshold.value = -16;
      comp.knee.value = 20;
      comp.ratio.value = 3.2;
      comp.attack.value = 0.015;
      comp.release.value = 0.28;
      this.masterCompressor = comp;

      const master = ctx.createGain();
      master.gain.value = 0.92;
      this.masterGain = master;

      subGuard.connect(comp);
      comp.connect(master);
      master.connect(ctx.destination);

      // Ambience bus: warm lowpass ceiling + subtle vocal-presence carve so speech stays effortless.
      this.ambienceToneFilter = ctx.createBiquadFilter();
      this.ambienceToneFilter.type = "lowpass";
      this.ambienceToneFilter.frequency.value = 4200;
      this.ambienceToneFilter.Q.value = 0.5;

      this.ambienceVoiceCarve = ctx.createBiquadFilter();
      this.ambienceVoiceCarve.type = "peaking";
      this.ambienceVoiceCarve.frequency.value = 2100;
      this.ambienceVoiceCarve.Q.value = 0.9;
      this.ambienceVoiceCarve.gain.value = -2.0;

      this.duckGain = ctx.createGain();
      this.duckGain.gain.value = 1;

      this.ambienceGain = ctx.createGain();
      this.ambienceGain.gain.value = this.ambienceEnabled ? this.ambienceVolume : 0;

      this.ambienceGain.connect(this.ambienceToneFilter);
      this.ambienceToneFilter.connect(this.ambienceVoiceCarve);
      this.ambienceVoiceCarve.connect(this.duckGain);
      this.duckGain.connect(subGuard);

      // SFX bus: slightly ducked under speech so cues sit naturally behind narration.
      this.sfxDuckGain = ctx.createGain();
      this.sfxDuckGain.gain.value = 1;

      this.sfxGain = ctx.createGain();
      this.sfxGain.gain.value = this.sfxEnabled ? this.sfxVolume : 0;

      const sfxWarmth = ctx.createBiquadFilter();
      sfxWarmth.type = "lowpass";
      sfxWarmth.frequency.value = 5400;
      sfxWarmth.Q.value = 0.5;

      this.sfxGain.connect(sfxWarmth);
      sfxWarmth.connect(this.sfxDuckGain);
      this.sfxDuckGain.connect(subGuard);
    }
    if (this.ctx.state === "suspended") {
      void this.ctx.resume().catch(() => {});
    }
    return this.ctx;
  }

  /**
   * Generates an 8-second stereo pink-noise buffer with an equal-power wrap crossfade
   * so loops have zero boundary clicks and gentle headphone spaciousness.
   */
  private getPinkNoiseBuffer(ctx: AudioContext): AudioBuffer {
    if (this.noiseBuffer && this.noiseBuffer.sampleRate === ctx.sampleRate) {
      return this.noiseBuffer;
    }
    const sr = ctx.sampleRate;
    const durationSec = 8;
    const fadeSamples = Math.floor(sr * 0.6);
    const totalLen = sr * durationSec;
    const rawLen = totalLen + fadeSamples;
    const buf = ctx.createBuffer(2, totalLen, sr);

    for (let ch = 0; ch < 2; ch += 1) {
      const raw = new Float32Array(rawLen);
      let b0 = 0, b1 = 0, b2 = 0, b3 = 0, b4 = 0, b5 = 0, b6 = 0;
      for (let i = 0; i < rawLen; i += 1) {
        const white = Math.random() * 2 - 1;
        b0 = 0.99886 * b0 + white * 0.0555179;
        b1 = 0.99332 * b1 + white * 0.0750759;
        b2 = 0.96900 * b2 + white * 0.1538520;
        b3 = 0.86650 * b3 + white * 0.3104856;
        b4 = 0.55000 * b4 + white * 0.5329522;
        b5 = -0.7616 * b5 - white * 0.0168980;
        raw[i] = (b0 + b1 + b2 + b3 + b4 + b5 + b6 + white * 0.5362) * 0.036;
        b6 = white * 0.115926;
      }
      const out = buf.getChannelData(ch);
      for (let i = 0; i < totalLen; i += 1) {
        out[i] = raw[i];
      }
      // Equal-power crossfade tail back into head for seamless looping.
      for (let i = 0; i < fadeSamples; i += 1) {
        const t = i / fadeSamples;
        const fadeOut = Math.cos(t * Math.PI * 0.5);
        const fadeIn = Math.sin(t * Math.PI * 0.5);
        out[i] = raw[i] * fadeIn + raw[totalLen + i] * fadeOut;
      }
    }
    this.noiseBuffer = buf;
    return buf;
  }

  /**
   * Generates an 8-second stereo brown-noise buffer for warm, non-fatiguing low rumble/rain body.
   */
  private getBrownNoiseBuffer(ctx: AudioContext): AudioBuffer {
    if (this.brownNoiseBuffer && this.brownNoiseBuffer.sampleRate === ctx.sampleRate) {
      return this.brownNoiseBuffer;
    }
    const sr = ctx.sampleRate;
    const durationSec = 8;
    const fadeSamples = Math.floor(sr * 0.8);
    const totalLen = sr * durationSec;
    const rawLen = totalLen + fadeSamples;
    const buf = ctx.createBuffer(2, totalLen, sr);

    for (let ch = 0; ch < 2; ch += 1) {
      const raw = new Float32Array(rawLen);
      let last = 0;
      for (let i = 0; i < rawLen; i += 1) {
        const white = Math.random() * 2 - 1;
        last = (last + 0.02 * white) / 1.02;
        raw[i] = last * 0.7;
      }
      const out = buf.getChannelData(ch);
      for (let i = 0; i < totalLen; i += 1) {
        out[i] = raw[i];
      }
      for (let i = 0; i < fadeSamples; i += 1) {
        const t = i / fadeSamples;
        const fadeOut = Math.cos(t * Math.PI * 0.5);
        const fadeIn = Math.sin(t * Math.PI * 0.5);
        out[i] = raw[i] * fadeIn + raw[totalLen + i] * fadeOut;
      }
    }
    this.brownNoiseBuffer = buf;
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
      this.ambienceGain.gain.setTargetAtTime(target, this.ctx.currentTime, 0.2);
    }
    if (this.ctx && this.sfxGain) {
      const target = this.sfxEnabled ? this.sfxVolume : 0;
      this.sfxGain.gain.setTargetAtTime(target, this.ctx.currentTime, 0.1);
    }
  }

  setDucking(ducked: boolean): void {
    if (!this.ctx) return;
    const now = this.ctx.currentTime;
    if (this.duckGain) {
      this.duckGain.gain.cancelScheduledValues(now);
      // Dip ambience smoothly to 32% under speech and restore gracefully afterward.
      this.duckGain.gain.setTargetAtTime(ducked ? 0.32 : 1.0, now, ducked ? 0.18 : 0.6);
    }
    if (this.ambienceVoiceCarve) {
      this.ambienceVoiceCarve.gain.cancelScheduledValues(now);
      // Deeper vocal-band pocket while speech is active for crisp intelligibility.
      this.ambienceVoiceCarve.gain.setTargetAtTime(ducked ? -5.0 : -1.5, now, ducked ? 0.18 : 0.5);
    }
    if (this.sfxDuckGain) {
      this.sfxDuckGain.gain.cancelScheduledValues(now);
      // Gently sit action SFX slightly behind active narration.
      this.sfxDuckGain.gain.setTargetAtTime(ducked ? 0.72 : 1.0, now, ducked ? 0.15 : 0.45);
    }
  }

  startAmbience(bedId: AmbientBedId): void {
    if (bedId === "none" || !this.ambienceEnabled) {
      this.stopAmbience();
      return;
    }
    if (this.activeBedId === bedId && this.activeBedStop) {
      const ctx = this.ensureContext();
      if (ctx && this.ambienceGain) {
        this.ambienceGain.gain.setTargetAtTime(this.ambienceVolume, ctx.currentTime, 0.35);
      }
      return;
    }
    this.stopAmbience();
    const ctx = this.ensureContext();
    if (!ctx || !this.ambienceGain) return;

    this.activeBedId = bedId;
    const bedGain = ctx.createGain();
    bedGain.gain.setValueAtTime(0.0001, ctx.currentTime);
    bedGain.connect(this.ambienceGain);
    const fadeIn = () => {
      bedGain.gain.setValueAtTime(0.0001, ctx.currentTime);
      bedGain.gain.exponentialRampToValueAtTime(1, ctx.currentTime + 1.3);
    };

    let active = true;
    const stopCallbacks: (() => void)[] = [];
    const timers: number[] = [];

    const addNoiseLayer = (
      bufferType: "pink" | "brown",
      type: BiquadFilterType,
      freq: number,
      q: number,
      gainVal: number,
      lfoA?: { freq: number; depth: number },
      lfoB?: { freq: number; depth: number },
      ampLfo?: { freq: number; depth: number }
    ) => {
      const src = ctx.createBufferSource();
      src.buffer =
        bufferType === "brown" ? this.getBrownNoiseBuffer(ctx) : this.getPinkNoiseBuffer(ctx);
      src.loop = true;
      // Offset loop start randomly per layer so multiple layers never align.
      src.start(0, randRange(0, 6));

      const filter = ctx.createBiquadFilter();
      filter.type = type;
      filter.frequency.value = freq;
      filter.Q.value = q;

      const g = ctx.createGain();
      g.gain.value = gainVal;

      const attachLfo = (param: AudioParam, cfg: { freq: number; depth: number }) => {
        const lfo = ctx.createOscillator();
        const lfoG = ctx.createGain();
        lfo.type = "sine";
        lfo.frequency.value = cfg.freq;
        lfoG.gain.value = cfg.depth;
        lfo.connect(lfoG);
        lfoG.connect(param);
        lfo.start();
        stopCallbacks.push(() => lfo.stop());
      };

      if (lfoA) attachLfo(filter.frequency, lfoA);
      if (lfoB) attachLfo(filter.frequency, lfoB);
      if (ampLfo) attachLfo(g.gain, ampLfo);

      src.connect(filter);
      filter.connect(g);
      g.connect(bedGain);
      stopCallbacks.push(() => src.stop());
    };

    const addWarmTone = (
      freq: number,
      type: OscillatorType,
      gainVal: number,
      filterFreq: number,
      detune = 0,
      breathFreq?: number,
      breathDepth?: number
    ) => {
      const osc = ctx.createOscillator();
      osc.type = type;
      osc.frequency.value = freq;
      osc.detune.value = detune;

      const filter = ctx.createBiquadFilter();
      filter.type = "lowpass";
      filter.frequency.value = filterFreq;
      filter.Q.value = 0.7;

      const g = ctx.createGain();
      g.gain.value = gainVal;

      if (breathFreq && breathDepth) {
        const lfo = ctx.createOscillator();
        const lfoG = ctx.createGain();
        lfo.frequency.value = breathFreq;
        lfoG.gain.value = breathDepth;
        lfo.connect(lfoG);
        lfoG.connect(g.gain);
        lfo.start();
        stopCallbacks.push(() => lfo.stop());
      }

      osc.connect(filter);
      filter.connect(g);
      g.connect(bedGain);
      osc.start();
      stopCallbacks.push(() => osc.stop());
    };

    // Irregular sparse cozy fireplace pops (never rhythmic or static-y).
    const scheduleHearthPop = () => {
      if (!active) return;
      const delay = randRange(1200, 4200);
      const id = window.setTimeout(() => {
        if (!active) return;
        const t = ctx.currentTime;
        const popCount = Math.random() < 0.35 ? 2 : 1;
        for (let i = 0; i < popCount; i += 1) {
          const offset = i * randRange(0.06, 0.16);
          const s = ctx.createBufferSource();
          s.buffer = this.getPinkNoiseBuffer(ctx);
          const f = ctx.createBiquadFilter();
          f.type = "bandpass";
          f.frequency.value = randRange(750, 1450);
          f.Q.value = 2.0;
          const g = ctx.createGain();
          g.gain.setValueAtTime(0.0001, t + offset);
          g.gain.exponentialRampToValueAtTime(randRange(0.05, 0.11), t + offset + 0.006);
          g.gain.exponentialRampToValueAtTime(0.0001, t + offset + randRange(0.025, 0.055));
          s.connect(f);
          f.connect(g);
          g.connect(bedGain);
          s.start(t + offset, randRange(0, 6), 0.08);
        }
        scheduleHearthPop();
      }, delay);
      timers.push(id);
    };

    // Soft breathing tanpura string plucks (Sa - Pa - Sa - low Sa) — warm & meditative.
    const tanpuraNotes = [196.0, 130.81, 130.81, 65.41]; // G3, C3, C3, C2
    let tanpuraStep = 0;
    const scheduleTanpuraPluck = () => {
      if (!active) return;
      const note = tanpuraNotes[tanpuraStep % tanpuraNotes.length];
      tanpuraStep += 1;
      const t = ctx.currentTime;
      const dur = 5.4;

      const osc1 = ctx.createOscillator();
      osc1.type = "triangle";
      osc1.frequency.value = note;
      osc1.detune.value = randRange(-2, 2);

      const osc2 = ctx.createOscillator();
      osc2.type = "sine";
      osc2.frequency.value = note * 2;
      osc2.detune.value = 1.5;

      const filter = ctx.createBiquadFilter();
      filter.type = "lowpass";
      filter.frequency.setValueAtTime(Math.min(540, note * 3.2), t);
      filter.frequency.exponentialRampToValueAtTime(Math.max(140, note * 1.4), t + dur);
      filter.Q.value = 0.8;

      const g = ctx.createGain();
      g.gain.setValueAtTime(0.0001, t);
      g.gain.linearRampToValueAtTime(note < 100 ? 0.075 : 0.055, t + 0.55);
      g.gain.exponentialRampToValueAtTime(0.0001, t + dur);

      osc1.connect(filter);
      osc2.connect(filter);
      filter.connect(g);
      g.connect(bedGain);
      osc1.start(t);
      osc2.start(t);
      osc1.stop(t + dur + 0.1);
      osc2.stop(t + dur + 0.1);

      const id = window.setTimeout(scheduleTanpuraPluck, 2600);
      timers.push(id);
    };

    const startFallbackBed = () => {
      fadeIn();
      switch (bedId) {
        case "rain-monsoon":
          // Warm distant body + silky rain curtain with two non-harmonic gentle swells.
          addNoiseLayer("brown", "lowpass", 360, 0.5, 0.55);
          addNoiseLayer(
            "pink",
            "lowpass",
            2100,
            0.55,
            0.52,
            { freq: 0.07, depth: 260 },
            { freq: 0.13, depth: 140 }
          );
          break;
        case "storm-wind":
          // Low soft rumble + organic wind gusts (low Q so it never whistles).
          addNoiseLayer("brown", "lowpass", 170, 0.6, 0.65);
          addNoiseLayer(
            "pink",
            "bandpass",
            360,
            0.95,
            0.58,
            { freq: 0.05, depth: 120 },
            { freq: 0.11, depth: 75 }
          );
          break;
        case "forest-breeze":
          // Gentle leaf rustle without harsh high-frequency hiss.
          addNoiseLayer("brown", "lowpass", 240, 0.5, 0.25);
          addNoiseLayer(
            "pink",
            "bandpass",
            820,
            0.72,
            0.42,
            { freq: 0.06, depth: 180 },
            { freq: 0.14, depth: 90 }
          );
          addNoiseLayer(
            "pink",
            "bandpass",
            1650,
            0.6,
            0.11,
            { freq: 0.09, depth: 280 }
          );
          break;
        case "ocean-waves":
          // Overlapping non-harmonic ocean swells + gentle distant foam.
          addNoiseLayer(
            "brown",
            "lowpass",
            380,
            0.6,
            0.78,
            { freq: 0.075, depth: 150 },
            { freq: 0.115, depth: 85 },
            { freq: 0.075, depth: 0.18 }
          );
          addNoiseLayer(
            "pink",
            "bandpass",
            780,
            0.5,
            0.16,
            { freq: 0.075, depth: 180 },
            undefined,
            { freq: 0.075, depth: 0.08 }
          );
          break;
        case "hearth-fire":
          addNoiseLayer("brown", "lowpass", 220, 0.55, 0.52);
          addNoiseLayer("pink", "lowpass", 480, 0.5, 0.2, { freq: 0.19, depth: 90 });
          scheduleHearthPop();
          break;
        case "tanpura-temple":
          // Subtle warm breath bed + periodic gentle tanpura plucks (zero harsh sawtooth buzz).
          addWarmTone(130.81, "sine", 0.04, 320, -2, 0.08, 0.012);
          addWarmTone(196.0, "sine", 0.025, 420, 2, 0.06, 0.008);
          addNoiseLayer("brown", "lowpass", 200, 0.5, 0.18);
          scheduleTanpuraPluck();
          break;
        case "spacecraft-hum":
          addWarmTone(73.42, "sine", 0.075, 160, 0, 0.05, 0.012);
          addWarmTone(110.0, "triangle", 0.028, 210, 1.5);
          addNoiseLayer("brown", "lowpass", 230, 0.65, 0.3);
          break;
        case "library-warm":
        default:
          // Cozy muffled room tone that vanishes into the background during reading.
          addNoiseLayer("brown", "lowpass", 280, 0.5, 0.34);
          break;
      }
    };

    this.activeBedStop = () => {
      active = false;
      for (const id of timers) window.clearTimeout(id);
      const now = ctx.currentTime;
      bedGain.gain.cancelScheduledValues(now);
      bedGain.gain.setTargetAtTime(0.0001, now, 0.32);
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
      }, 1700);
    };

    // Warm the page-turn sound while the first narration is being prepared.
    if (this.sfxEnabled) void this.loadRecording(ctx, "/audio/sfx/page-flip.mp3").catch(() => {});
    const url = `/audio/ambience/${AMBIENCE_RECORDINGS[bedId]}.mp3`;
    void this.loadRecording(ctx, url).then(buffer => {
      if (!active) return;
      const source = ctx.createBufferSource();
      source.buffer = buffer;
      source.loop = true;
      source.connect(bedGain);
      fadeIn();
      source.start(0, randRange(0, buffer.duration));
      stopCallbacks.push(() => source.stop());
    }).catch(() => {
      if (active) startFallbackBed();
    });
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
    this.cueRevision += 1;
    for (const id of this.scheduledTimers) {
      window.clearTimeout(id);
    }
    this.scheduledTimers = [];
  }

  schedulePageCues(
    text: string,
    palette: SfxCueId[] | undefined,
    estimatedDurationMs: number
  ): void {
    this.clearScheduledCues();
    if (!this.sfxEnabled || !text.trim()) return;
    // Keep short pages calm (max 1 cue); allow 2 only on long passages (> 1,100 chars).
    const maxCues = text.trim().length > 1100 ? 2 : 1;
    const matches = detectActionCues(text, palette, maxCues);
    const safeDuration = Math.max(5_000, Math.min(estimatedDurationMs, 60_000));

    let lastScheduledMs = -MIN_SCHEDULED_GAP_MS;
    for (const match of matches) {
      // Keep cues out of the opening/closing edge so they never collide with page-flip.
      const clampedRatio = Math.min(0.84, Math.max(0.16, match.ratio));
      const delayMs = Math.round(clampedRatio * safeDuration);
      if (delayMs - lastScheduledMs < MIN_SCHEDULED_GAP_MS) continue;
      lastScheduledMs = delayMs;
      const timer = window.setTimeout(() => {
        this.playSfx(match.cueId);
      }, delayMs);
      this.scheduledTimers.push(timer);
    }
  }

  playSfx(cueId: SfxCueId, options?: { force?: boolean }): void {
    if (!this.sfxEnabled) return;
    const isUi = UI_CUES.has(cueId);
    const nowMs = Date.now();
    if (!isUi && !options?.force) {
      if (nowMs - this.lastActionCueAt < GLOBAL_ACTION_COOLDOWN_MS) return;
      const prevCueAt = this.lastCueAt.get(cueId) ?? 0;
      if (nowMs - prevCueAt < PER_CUE_COOLDOWN_MS) return;
    }
    if (!isUi) {
      this.lastActionCueAt = nowMs;
      this.lastCueAt.set(cueId, nowMs);
    }

    const ctx = this.ensureContext();
    if (!ctx || !this.sfxGain) return;

    if (RECORDED_CUES.has(cueId)) {
      const revision = this.cueRevision;
      const output = this.sfxGain;
      const canPlay = () => this.sfxEnabled && (isUi || options?.force || revision === this.cueRevision);
      void this.loadRecording(ctx, `/audio/sfx/${cueId}.mp3`).then(buffer => {
        if (!canPlay()) return;
        const source = ctx.createBufferSource();
        source.buffer = buffer;
        source.playbackRate.value = randRange(.96, 1.04);
        source.connect(output);
        source.start();
      }).catch(() => {
        if (canPlay()) this.playProceduralCue(ctx, output, cueId);
      });
      return;
    }

    this.playProceduralCue(ctx, this.sfxGain, cueId);
  }

  private loadRecording(ctx: AudioContext, url: string): Promise<AudioBuffer> {
    const cached = this.audioBufferCache.get(url);
    if (cached) return cached;
    const pending = fetch(url, { signal: AbortSignal.timeout(8_000) })
      .then(async response => {
        if (!response.ok) throw new Error(`Audio asset unavailable: ${url}`);
        return ctx.decodeAudioData(await response.arrayBuffer());
      })
      .catch(err => {
        this.audioBufferCache.delete(url);
        throw err;
      });
    this.audioBufferCache.set(url, pending);
    return pending;
  }

  private playProceduralCue(ctx: AudioContext, out: AudioNode, cueId: SfxCueId): void {
    const now = ctx.currentTime;
    // Tiny organic variation so repeated cues across a book never feel robotic.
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
        opts.buffer === "brown" ? this.getBrownNoiseBuffer(ctx) : this.getPinkNoiseBuffer(ctx);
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
      const attack = Math.min(opts.attack ?? Math.min(0.08, opts.duration * 0.25), opts.duration * 0.5);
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
        // Soft natural paper brush (no sharp high-freq hiss).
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
        // Distant rolling thunder with gentle attack and secondary roll (never startling).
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
        // Soft wooden filtered creak instead of raw sawtooth buzz.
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
        // Warm hollow wooden knocks (body + muted tap transient).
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
        // Web Audio-scheduled soft muffled footsteps (zero leaked setTimeout timers).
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
        // Pair of tiny warm hearth pops.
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
        // Singing-bowl / brass temple bell with warm inharmonic overtones.
        playWarmTone({ freqStart: 264, freqEnd: 263, duration: 3.1, attack: 0.018, peak: 0.14 });
        playWarmTone({ freqStart: 528, freqEnd: 525, duration: 2.6, attack: 0.012, peak: 0.11 });
        playWarmTone({ freqStart: 1058, freqEnd: 1051, duration: 1.7, attack: 0.01, peak: 0.045 });
        playWarmTone({ freqStart: 1457, freqEnd: 1446, duration: 1.1, attack: 0.008, peak: 0.022 });
        break;
      case "conch-swell":
        // Warm lowpassed śaṅkha horn swell (no harsh raw sawtooth).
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
        // Distant muted battlefield kettle drum (cinematic, never booming).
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
        // Soft rounded telemetry chime (no shrill high-freq beep).
        playWarmTone({
          freqStart: 920,
          duration: 0.24,
          attack: 0.03,
          peak: 0.085,
          type: "sine",
        });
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
        // Gentle warm triad completion chime.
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
}

export const audioEngine = new ImmersiveAudioEngine();
