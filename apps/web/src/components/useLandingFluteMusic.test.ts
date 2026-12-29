import assert from "node:assert/strict";
import test from "node:test";
import { FLUTE_CHAPTER_PHRASES, getFlutePhrase, midiToFrequency } from "./useLandingFluteMusic.js";

test("FLUTE_CHAPTER_PHRASES provides 5 non-empty pentatonic phrases for all chapters", () => {
  assert.equal(Object.keys(FLUTE_CHAPTER_PHRASES).length, 5);
  for (const phrase of Object.values(FLUTE_CHAPTER_PHRASES)) {
    assert.ok(phrase.length >= 4);
    assert.ok(phrase.some((n) => n.midi !== null));
  }
});

test("midiToFrequency and getFlutePhrase return accurate pitch and safe fallback", () => {
  assert.equal(Math.round(midiToFrequency(69)), 440);
  assert.equal(getFlutePhrase("unknown"), FLUTE_CHAPTER_PHRASES.cover);
  assert.equal(getFlutePhrase("voices"), FLUTE_CHAPTER_PHRASES.voices);
});
