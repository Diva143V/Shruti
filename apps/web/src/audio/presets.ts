import type { AmbientBedId, SfxCueId } from "@book-tale/shared";

export const AMBIENCE_RECORDINGS: Record<Exclude<AmbientBedId, "none">, string> = {
  "library-warm": "paper-room",
  "hearth-fire": "hearth",
  "rain-monsoon": "rain",
  "storm-wind": "storm",
  "forest-breeze": "forest",
  "ocean-waves": "water",
  "tanpura-temple": "courtyard",
  "spacecraft-hum": "machinery",
};

export const RECORDED_CUES = new Set<SfxCueId>([
  "page-flip",
  "knock",
  "rain-swell",
  "wave-wash",
  "wind-gust",
  "fire-crackle",
  "door-creak",
  "footsteps",
  "temple-bell",
  "conch-swell",
  "war-drum",
  "thunder",
]);

// Tuned for comfortable continuous listening: generous spacing so cues feel atmospheric, never busy.
export const GLOBAL_ACTION_COOLDOWN_MS = 14_000;
export const PER_CUE_COOLDOWN_MS = 45_000;
export const MIN_SCHEDULED_GAP_MS = 16_000;
export const UI_CUES = new Set<SfxCueId>(["page-flip", "mic-start", "mic-end", "chime-complete"]);

export function randRange(min: number, max: number): number {
  return min + Math.random() * (max - min);
}
