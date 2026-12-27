import type { AmbientBedId } from "@book-tale/shared";
import type { AudioBufferCache } from "./bufferCache";
import { AMBIENCE_RECORDINGS, randRange } from "./presets";

export function startAmbienceBed(
  ctx: AudioContext,
  ambienceGain: GainNode,
  cache: AudioBufferCache,
  bedId: Exclude<AmbientBedId, "none">,
  sfxEnabled: boolean
): () => void {
  const bedGain = ctx.createGain();
  bedGain.gain.setValueAtTime(0.0001, ctx.currentTime);
  bedGain.connect(ambienceGain);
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
      bufferType === "brown" ? cache.getBrownNoiseBuffer(ctx) : cache.getPinkNoiseBuffer(ctx);
    src.loop = true;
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
        s.buffer = cache.getPinkNoiseBuffer(ctx);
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
        addNoiseLayer("pink", "bandpass", 1650, 0.6, 0.11, { freq: 0.09, depth: 280 });
        break;
      case "ocean-waves":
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
        addNoiseLayer("brown", "lowpass", 280, 0.5, 0.34);
        break;
    }
  };

  if (sfxEnabled) void cache.loadRecording(ctx, "/audio/sfx/page-flip.mp3").catch(() => {});
  const url = `/audio/ambience/${AMBIENCE_RECORDINGS[bedId]}.mp3`;
  void cache
    .loadRecording(ctx, url)
    .then((buffer) => {
      if (!active) return;
      const source = ctx.createBufferSource();
      source.buffer = buffer;
      source.loop = true;
      source.connect(bedGain);
      fadeIn();
      source.start(0, randRange(0, buffer.duration));
      stopCallbacks.push(() => source.stop());
    })
    .catch(() => {
      if (active) startFallbackBed();
    });

  return () => {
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
}
