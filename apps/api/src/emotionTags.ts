import type { BookEmotionMood } from "@book-tale/shared";

/**
 * Adds sparse, tasteful inline emotion cues exclusively for bulbul:v4-pro TTS.
 * Returns text completely untouched for bulbul:v4-flash and bulbul:v3 so tags
 * are never read literally or displayed in visible prose.
 */
export function applyProEmotionTags(
  text: string,
  ttsModel: string,
  mood?: BookEmotionMood
): string {
  const clean = text.trim();
  if (!clean || ttsModel !== "bulbul:v4-pro") return clean;
  // Respect text that already contains an explicit Pro emotion/sound tag.
  if (/<(?:happy|sad|angry|whisper|excited|calm|gentle|serious)>/i.test(clean)) {
    return clean;
  }

  if (/\b(?:whispered|whispers|murmured|softly said|hushed)\b/i.test(clean)) {
    return `<whisper>${clean}`;
  }
  if (/\b(?:sighed|let out a sigh|exhaled heavily)\b/i.test(clean)) {
    return `${clean} [SIGH]`;
  }
  if (/\b(?:laughed|chuckled|burst out laughing)\b/i.test(clean)) {
    return `${clean} [LAUGH]`;
  }

  if (mood === "suspense") return `<whisper>${clean}`;
  if (mood === "warm" || mood === "lively") return `<happy>${clean}`;
  return clean;
}
