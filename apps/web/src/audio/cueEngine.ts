import type { SfxCueId } from "@book-tale/shared";

export interface ActionCueMatch {
  cueId: SfxCueId;
  /** Approximate position inside the text (0.08..0.88) so SFX lands naturally mid-narration. */
  ratio: number;
}

const CUE_RULES: readonly { cueId: SfxCueId; pattern: RegExp }[] = [
  { cueId: "thunder", pattern: /\b(thunder|lightning|storm(?:y|ed)?|tempest|bolt)\b/i },
  { cueId: "rain-swell", pattern: /\b(rain(?:y|ing|ed|drops?)?|monsoon|downpour|drizzle)\b/i },
  { cueId: "door-creak", pattern: /\b(door\s+creak(?:ed|s)?|creaked\s+open|gate\s+creak|hinge(?:s|d)?)\b/i },
  { cueId: "knock", pattern: /\b(knock(?:ed|ing|s)?\s+(?:at|on)|tapped\s+on\s+the\s+door)\b/i },
  { cueId: "footsteps", pattern: /\b(footsteps|walking\s+down|paced\s+across|steps\s+echoed)\b/i },
  { cueId: "fire-crackle", pattern: /\b(fire(?:place|light)?|hearth|flames?|ember|bonfire|candle|lamp\s+flicker)\b/i },
  { cueId: "wave-wash", pattern: /\b(waves?|ocean|shore|sea\b|river|tide|harbour|harbor|boat)\b/i },
  { cueId: "conch-swell", pattern: /\b(conch|shankha|śaṅkha|panchajanya|pāñcajanya|blowing\s+the\s+horn)\b/i },
  { cueId: "temple-bell", pattern: /\b(temple|bell(?:s)?|gong|chant(?:ed|ing)?|sanctum|shrine|mantra|ashram)\b/i },
  { cueId: "war-drum", pattern: /\b(war\s+drum|drums?|battlefield|kurukshetra|kurukṣetra|chariot|arrows?|swords?|marching|army)\b/i },
  { cueId: "radio-ping", pattern: /\b(radio|signal|beep|ping|telemetry|console|airlock|orbit|spacecraft|starship)\b/i },
  { cueId: "wind-gust", pattern: /\b(wind(?:s|y)?|gale|breeze|gust|howl(?:ed|ing)?|draft)\b/i },
];

/**
 * Finds up to `maxCues` subtle action cues matching the prose, prioritizing cues
 * in the book's curated SFX palette so effects always stay faithful to the world.
 */
export function detectActionCues(
  text: string,
  allowedPalette?: SfxCueId[],
  maxCues = 2
): ActionCueMatch[] {
  const clean = text.trim();
  if (!clean || maxCues <= 0) return [];

  const allowedSet = allowedPalette?.length ? new Set(allowedPalette) : null;
  const matches: ActionCueMatch[] = [];
  const used = new Set<SfxCueId>();

  for (const rule of CUE_RULES) {
    if (allowedSet && !allowedSet.has(rule.cueId)) continue;
    if (used.has(rule.cueId)) continue;
    const match = rule.pattern.exec(clean);
    if (!match) continue;
    used.add(rule.cueId);
    const rawRatio = match.index / Math.max(1, clean.length);
    matches.push({
      cueId: rule.cueId,
      ratio: Math.min(0.88, Math.max(0.08, rawRatio)),
    });
  }

  matches.sort((a, b) => a.ratio - b.ratio);
  return matches.slice(0, maxCues);
}
