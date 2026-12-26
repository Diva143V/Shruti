import type { SfxCueId } from "@book-tale/shared";

export interface ActionCueMatch {
  cueId: SfxCueId;
  /** Approximate position inside the text (0.08..0.88) so SFX lands naturally mid-narration. */
  ratio: number;
}

const CUE_RULES: readonly { cueId: SfxCueId; pattern: RegExp }[] = [
  { cueId: "thunder", pattern: /\b(thunder(?:clap|storm|ed)?|(?:flash|bolt) of lightning)\b/i },
  { cueId: "rain-swell", pattern: /\b(rain(?:y|ing|ed|drops?)?|monsoon|downpour|drizzle)\b/i },
  { cueId: "door-creak", pattern: /\b(?:creak(?:ed|ing|s)?\s+open|(?:door|gate|hinge)\b[^.!?]{0,22}\bcreak(?:ed|ing|s)?)\b/i },
  { cueId: "knock", pattern: /\b(knock(?:ed|ing|s)?\s+(?:at|on)|tapped\s+on\s+the\s+door)\b/i },
  { cueId: "footsteps", pattern: /\b(footsteps|walking\s+down|paced\s+across|steps\s+echoed)\b/i },
  { cueId: "fire-crackle", pattern: /\b(fireplace|hearth|embers?|bonfire|crackling fire)\b/i },
  { cueId: "wave-wash", pattern: /\b(?:waves?\s+(?:broke|washed|lapped|crashed)|water\s+(?:lapped|washed)|surf)\b/i },
  { cueId: "conch-swell", pattern: /(?:\b(?:blew|sounded)\s+(?:the\s+|a\s+)?(?:conch|shankha|śaṅkha|horn)|(?:conch|shankha|śaṅkha)\s+(?:rang|sounded))/i },
  { cueId: "temple-bell", pattern: /\b(?:(?:temple|shrine)\s+(?:bell|gong)|(?:bell|gong)\s+(?:rang|tolled|sounded))\b/i },
  { cueId: "war-drum", pattern: /\b(?:war\s+drums?|drums?\s+(?:sounded|beat|rolled|thudded))\b/i },
  { cueId: "radio-ping", pattern: /\b(?:beep(?:ed|ing|s)?|(?:radio|receiver|console)\s+(?:clicked|chirped|pinged))\b/i },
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

  const allowedSet = allowedPalette ? new Set(allowedPalette) : null;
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
