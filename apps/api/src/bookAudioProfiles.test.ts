import test from "node:test";
import assert from "node:assert/strict";
import { books } from "./books.js";
import { BOOK_AUDIO_PROFILES, inferAudioProfileForUpload } from "./bookAudioProfiles.js";
import { applyProEmotionTags } from "./emotionTags.js";
import { DEFAULT_VOICE_SETTINGS, VOICE_OPTIONS, voiceSettingsSchema } from "./voiceCatalog.js";

test("all 33 catalog books have distinct Flash personas and valid tuning ranges", () => {
  const v4Flash = VOICE_OPTIONS.models.find((m) => m.id === "bulbul:v4-flash");
  assert.ok(v4Flash);
  const validSpeakers = new Set(v4Flash.speakers.map((s) => s.id));
  const proSpeakers = new Set(
    VOICE_OPTIONS.models.find(model => model.id === "bulbul:v4-pro")?.speakers.map(speaker => speaker.id)
  );
  const usedSpeakers = new Set<string>();

  assert.equal(books.length, 33);
  for (const book of books) {
    const profile = book.audioProfile ?? BOOK_AUDIO_PROFILES[book.id];
    assert.ok(profile, `Missing audioProfile for ${book.id}`);
    assert.ok(
      validSpeakers.has(profile.speaker),
      `Unknown speaker "${profile.speaker}" on ${book.id}`
    );
    assert.ok(!usedSpeakers.has(profile.speaker), `Repeated narrator on ${book.id}: ${profile.speaker}`);
    usedSpeakers.add(profile.speaker);
    assert.ok(proSpeakers.has(profile.proSpeaker ?? profile.speaker), `Unknown Pro narrator on ${book.id}`);
    const parsed = voiceSettingsSchema.safeParse({
      ...DEFAULT_VOICE_SETTINGS,
      speaker: profile.speaker,
      pace: profile.pace,
      pitch: profile.pitch,
      loudness: profile.loudness,
      temperature: profile.temperature,
    });
    assert.equal(parsed.success, true, `Invalid voice tuning on ${book.id}`);
    assert.ok(profile.sfxPalette.length >= 3, `${book.id} should have >= 3 SFX cues`);
    for (const [lang, regionalSpeaker] of Object.entries(profile.regionalSpeakers ?? {})) {
      assert.ok(
        validSpeakers.has(regionalSpeaker),
        `Unknown regional speaker "${regionalSpeaker}" (${lang}) on ${book.id}`
      );
    }
  }
});

test("inferAudioProfileForUpload classifies gothic, sci-fi, sacred, and monsoon romance PDFs", () => {
  const gothic = inferAudioProfileForUpload("House of Shadows", "Thriller & Suspense", [
    { page: 1, text: "Midnight thunder cracked over the dead house. A killer moved through the shadow." },
  ]);
  assert.equal(gothic.mood, "suspense");
  assert.equal(gothic.speaker, "rustom_en_suspense");

  const scifi = inferAudioProfileForUpload("Red Orbit", "Action & Sci-Fi", [
    { page: 1, text: "The star ship signal crossed Mars orbit toward the space station." },
  ]);
  assert.equal(scifi.ambience, "spacecraft-hum");
  assert.equal(scifi.mood, "lively");

  const romance = inferAudioProfileForUpload("Can We Be Strangers Again?", "Novels", [
    { page: 1, text: "On a rainy day in Goa on the balcony, love and tears lingered between strangers." },
  ]);
  assert.equal(romance.ambience, "rain-monsoon");
  assert.equal(romance.mood, "intimate");

  const sacred = inferAudioProfileForUpload("Daily Gita Reflections", "Philosophy", [
    { page: 1, text: "Dharma, karma, yoga, and the quiet temple meditation guide the soul." },
  ]);
  assert.equal(sacred.ambience, "tanpura-temple");
  assert.equal(sacred.mood, "devotional");
});

test("applyProEmotionTags modifies only bulbul:v4-pro TTS input", () => {
  assert.equal(
    applyProEmotionTags("She whispered softly into the hall.", "bulbul:v4-flash", "suspense"),
    "She whispered softly into the hall."
  );
  assert.equal(
    applyProEmotionTags("She whispered softly into the hall.", "bulbul:v3", "suspense"),
    "She whispered softly into the hall."
  );
  assert.equal(
    applyProEmotionTags("She whispered softly into the hall.", "bulbul:v4-pro", "contemplative"),
    "<whisper>She whispered softly into the hall."
  );
  assert.equal(
    applyProEmotionTags("He laughed out loud.", "bulbul:v4-pro", "warm"),
    "He laughed out loud. [LAUGH]"
  );
  assert.equal(
    applyProEmotionTags("<happy>Already tagged.", "bulbul:v4-pro", "suspense"),
    "<happy>Already tagged."
  );
  // Blanket mood tags must NOT be forced on ordinary prose.
  assert.equal(
    applyProEmotionTags("Freedom requires open disagreement.", "bulbul:v4-pro", "suspense"),
    "Freedom requires open disagreement."
  );
  assert.equal(
    applyProEmotionTags("They sat beneath the evening lamp.", "bulbul:v4-pro", "warm"),
    "They sat beneath the evening lamp."
  );
  assert.equal(
    applyProEmotionTags("Morning arrived over the quiet courtyard.", "bulbul:v4-pro", "lively"),
    "Morning arrived over the quiet courtyard."
  );
});
