import type { AmbientBedId, SfxCueId } from "@book-tale/shared";
import { startAmbienceBed } from "./ambienceLayer";
import { AudioBufferCache } from "./bufferCache";
import { detectActionCues } from "./cueEngine";
import { applyDucking, createAudioBus, type AudioBus } from "./ducking";
import {
  GLOBAL_ACTION_COOLDOWN_MS,
  MIN_SCHEDULED_GAP_MS,
  PER_CUE_COOLDOWN_MS,
  RECORDED_CUES,
  UI_CUES,
  randRange,
} from "./presets";
import { playProceduralCue } from "./sfxLayer";

export class ImmersiveAudioEngine {
  private bus: AudioBus | null = null;
  private cache = new AudioBufferCache();
  private activeBedId: AmbientBedId = "none";
  private activeBedStop: (() => void) | null = null;
  private lastActionCueAt = 0;
  private lastCueAt = new Map<SfxCueId, number>();
  private scheduledTimers: number[] = [];
  private cueRevision = 0;
  private ambienceVolume = 0.18;
  private sfxVolume = 0.32;
  private ambienceEnabled = false;
  private sfxEnabled = true;

  private ensureBus(): AudioBus | null {
    if (typeof window === "undefined") return null;
    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return null;
    if (!this.bus) {
      this.bus = createAudioBus(new AudioCtx(), {
        ambienceEnabled: this.ambienceEnabled,
        ambienceVolume: this.ambienceVolume,
        sfxEnabled: this.sfxEnabled,
        sfxVolume: this.sfxVolume,
      });
    }
    if (this.bus.ctx.state === "suspended") {
      void this.bus.ctx.resume().catch(() => {});
    }
    return this.bus;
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
    if (this.bus) {
      const targetAmbience = this.ambienceEnabled ? this.ambienceVolume : 0;
      this.bus.ambienceGain.gain.setTargetAtTime(targetAmbience, this.bus.ctx.currentTime, 0.2);
      const targetSfx = this.sfxEnabled ? this.sfxVolume : 0;
      this.bus.sfxGain.gain.setTargetAtTime(targetSfx, this.bus.ctx.currentTime, 0.1);
    }
  }

  setDucking(ducked: boolean): void {
    if (!this.bus) return;
    applyDucking(this.bus, ducked);
  }

  startAmbience(bedId: AmbientBedId): void {
    if (bedId === "none" || !this.ambienceEnabled) {
      this.stopAmbience();
      return;
    }
    if (this.activeBedId === bedId && this.activeBedStop) {
      const bus = this.ensureBus();
      if (bus) {
        bus.ambienceGain.gain.setTargetAtTime(this.ambienceVolume, bus.ctx.currentTime, 0.35);
      }
      return;
    }
    this.stopAmbience();
    const bus = this.ensureBus();
    if (!bus) return;

    this.activeBedId = bedId;
    this.activeBedStop = startAmbienceBed(
      bus.ctx,
      bus.ambienceGain,
      this.cache,
      bedId,
      this.sfxEnabled
    );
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
    const maxCues = text.trim().length > 1100 ? 2 : 1;
    const matches = detectActionCues(text, palette, maxCues);
    const safeDuration = Math.max(5_000, Math.min(estimatedDurationMs, 60_000));

    let lastScheduledMs = -MIN_SCHEDULED_GAP_MS;
    for (const match of matches) {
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

    const bus = this.ensureBus();
    if (!bus) return;

    if (RECORDED_CUES.has(cueId)) {
      const revision = this.cueRevision;
      const output = bus.sfxGain;
      const canPlay = () =>
        this.sfxEnabled && (isUi || options?.force || revision === this.cueRevision);
      void this.cache
        .loadRecording(bus.ctx, `/audio/sfx/${cueId}.mp3`)
        .then((buffer) => {
          if (!canPlay()) return;
          const source = bus.ctx.createBufferSource();
          source.buffer = buffer;
          source.playbackRate.value = randRange(0.96, 1.04);
          source.connect(output);
          source.start();
        })
        .catch(() => {
          if (canPlay()) playProceduralCue(bus.ctx, output, this.cache, cueId);
        });
      return;
    }

    playProceduralCue(bus.ctx, bus.sfxGain, this.cache, cueId);
  }
}

export const audioEngine = new ImmersiveAudioEngine();
