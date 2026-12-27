export interface AudioBus {
  ctx: AudioContext;
  masterGain: GainNode;
  masterCompressor: DynamicsCompressorNode;
  ambienceGain: GainNode;
  ambienceToneFilter: BiquadFilterNode;
  ambienceVoiceCarve: BiquadFilterNode;
  duckGain: GainNode;
  sfxDuckGain: GainNode;
  sfxGain: GainNode;
}

export function createAudioBus(
  ctx: AudioContext,
  initialPrefs: {
    ambienceEnabled: boolean;
    ambienceVolume: number;
    sfxEnabled: boolean;
    sfxVolume: number;
  }
): AudioBus {
  // Gentle master highpass removes tiring sub-bass headphone rumble.
  const subGuard = ctx.createBiquadFilter();
  subGuard.type = "highpass";
  subGuard.frequency.value = 52;
  subGuard.Q.value = 0.7;

  // Gentle master compressor/limiter prevents sudden loud peaks or clipping.
  const masterCompressor = ctx.createDynamicsCompressor();
  masterCompressor.threshold.value = -16;
  masterCompressor.knee.value = 20;
  masterCompressor.ratio.value = 3.2;
  masterCompressor.attack.value = 0.015;
  masterCompressor.release.value = 0.28;

  const masterGain = ctx.createGain();
  masterGain.gain.value = 0.92;

  subGuard.connect(masterCompressor);
  masterCompressor.connect(masterGain);
  masterGain.connect(ctx.destination);

  // Ambience bus: warm lowpass ceiling + subtle vocal-presence carve so speech stays effortless.
  const ambienceToneFilter = ctx.createBiquadFilter();
  ambienceToneFilter.type = "lowpass";
  ambienceToneFilter.frequency.value = 4200;
  ambienceToneFilter.Q.value = 0.5;

  const ambienceVoiceCarve = ctx.createBiquadFilter();
  ambienceVoiceCarve.type = "peaking";
  ambienceVoiceCarve.frequency.value = 2100;
  ambienceVoiceCarve.Q.value = 0.9;
  ambienceVoiceCarve.gain.value = -2.0;

  const duckGain = ctx.createGain();
  duckGain.gain.value = 1;

  const ambienceGain = ctx.createGain();
  ambienceGain.gain.value = initialPrefs.ambienceEnabled ? initialPrefs.ambienceVolume : 0;

  ambienceGain.connect(ambienceToneFilter);
  ambienceToneFilter.connect(ambienceVoiceCarve);
  ambienceVoiceCarve.connect(duckGain);
  duckGain.connect(subGuard);

  // SFX bus: slightly ducked under speech so cues sit naturally behind narration.
  const sfxDuckGain = ctx.createGain();
  sfxDuckGain.gain.value = 1;

  const sfxGain = ctx.createGain();
  sfxGain.gain.value = initialPrefs.sfxEnabled ? initialPrefs.sfxVolume : 0;

  const sfxWarmth = ctx.createBiquadFilter();
  sfxWarmth.type = "lowpass";
  sfxWarmth.frequency.value = 5400;
  sfxWarmth.Q.value = 0.5;

  sfxGain.connect(sfxWarmth);
  sfxWarmth.connect(sfxDuckGain);
  sfxDuckGain.connect(subGuard);

  return {
    ctx,
    masterGain,
    masterCompressor,
    ambienceGain,
    ambienceToneFilter,
    ambienceVoiceCarve,
    duckGain,
    sfxDuckGain,
    sfxGain,
  };
}

export function applyDucking(bus: AudioBus, ducked: boolean): void {
  const now = bus.ctx.currentTime;
  bus.duckGain.gain.cancelScheduledValues(now);
  // Dip ambience smoothly to 32% under speech and restore gracefully afterward.
  bus.duckGain.gain.setTargetAtTime(ducked ? 0.32 : 1.0, now, ducked ? 0.18 : 0.6);

  bus.ambienceVoiceCarve.gain.cancelScheduledValues(now);
  // Deeper vocal-band pocket while speech is active for crisp intelligibility.
  bus.ambienceVoiceCarve.gain.setTargetAtTime(ducked ? -5.0 : -1.5, now, ducked ? 0.18 : 0.5);

  bus.sfxDuckGain.gain.cancelScheduledValues(now);
  // Gently sit action SFX slightly behind active narration.
  bus.sfxDuckGain.gain.setTargetAtTime(ducked ? 0.72 : 1.0, now, ducked ? 0.15 : 0.45);
}
