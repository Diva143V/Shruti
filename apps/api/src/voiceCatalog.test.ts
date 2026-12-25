import test from "node:test";
import assert from "node:assert/strict";
import {
  clearSarvamKey,
  getSarvamKeyStatus,
  resolveSarvamKey,
  setSarvamKey,
} from "./userKeys.js";
import {
  DEFAULT_VOICE_SETTINGS,
  VOICE_OPTIONS,
  resolveVoiceSettings,
  voiceSettingsSchema,
} from "./voiceCatalog.js";

test("DEFAULT_VOICE_SETTINGS passes voiceSettingsSchema and catalog shape is complete", () => {
  const parsed = voiceSettingsSchema.safeParse(DEFAULT_VOICE_SETTINGS);
  assert.equal(parsed.success, true);
  assert.equal(VOICE_OPTIONS.models.length, 3);
  assert.equal(VOICE_OPTIONS.languages.length, 11);
  const v4Flash = VOICE_OPTIONS.models.find((m) => m.id === "bulbul:v4-flash");
  assert.equal(v4Flash?.speakers.length, 123);
  const v4Pro = VOICE_OPTIONS.models.find((m) => m.id === "bulbul:v4-pro");
  assert.equal(v4Pro?.speakers.length, 120);
  assert.equal(v4Pro?.defaultSpeaker, "aparna_en_companion");
  assert.equal(v4Pro?.supportsTemperature, false);
  assert.equal(v4Pro?.supportsCustomSpeaker, true);
  const v3 = VOICE_OPTIONS.models.find((m) => m.id === "bulbul:v3");
  assert.equal(v3?.speakers.length, 37);
  assert.equal(v3?.supportsCustomSpeaker, false);
});

test("voiceSettingsSchema enforces model-specific speakers and Sarvam ranges", () => {
  // Valid v3 speaker
  assert.equal(
    voiceSettingsSchema.safeParse({
      ...DEFAULT_VOICE_SETTINGS,
      ttsModel: "bulbul:v3",
      speaker: "shubh",
    }).success,
    true
  );

  // Reject v4 persona ID on v3
  assert.equal(
    voiceSettingsSchema.safeParse({
      ...DEFAULT_VOICE_SETTINGS,
      ttsModel: "bulbul:v3",
      speaker: "sanchita_en_companion",
    }).success,
    false
  );

  // Accept valid custom v4 persona ID on both Flash and Pro
  assert.equal(
    voiceSettingsSchema.safeParse({
      ...DEFAULT_VOICE_SETTINGS,
      ttsModel: "bulbul:v4-flash",
      speaker: "neha_en_narration",
    }).success,
    true
  );
  assert.equal(
    voiceSettingsSchema.safeParse({
      ...DEFAULT_VOICE_SETTINGS,
      ttsModel: "bulbul:v4-pro",
      speaker: "aparna_en_companion",
    }).success,
    true
  );

  // Reject malformed v4 speaker ID
  assert.equal(
    voiceSettingsSchema.safeParse({
      ...DEFAULT_VOICE_SETTINGS,
      ttsModel: "bulbul:v4-flash",
      speaker: "Bad Speaker!",
    }).success,
    false
  );

  // Reject out-of-range pace/pitch/loudness/temperature
  assert.equal(voiceSettingsSchema.safeParse({ ...DEFAULT_VOICE_SETTINGS, pace: 2.5 }).success, false);
  assert.equal(voiceSettingsSchema.safeParse({ ...DEFAULT_VOICE_SETTINGS, pitch: -0.9 }).success, false);
  assert.equal(voiceSettingsSchema.safeParse({ ...DEFAULT_VOICE_SETTINGS, loudness: 0.05 }).success, false);
  assert.equal(voiceSettingsSchema.safeParse({ ...DEFAULT_VOICE_SETTINGS, temperature: 1.5 }).success, false);
});

test("resolveVoiceSettings falls back safely on invalid combinations", () => {
  assert.deepEqual(
    resolveVoiceSettings({ ttsModel: "bulbul:v3", speaker: "sanchita_en_companion" }),
    DEFAULT_VOICE_SETTINGS
  );
  const custom = resolveVoiceSettings({
    ttsModel: "bulbul:v3",
    speaker: "ritu",
    languageCode: "hi-IN",
    pace: 1.25,
  });
  assert.equal(custom.ttsModel, "bulbul:v3");
  assert.equal(custom.speaker, "ritu");
  assert.equal(custom.languageCode, "hi-IN");
  assert.equal(custom.pace, 1.25);
});

test("session Sarvam keys are owner-isolated, masked, and fall back to env", () => {
  const ownerA = "owner-a-test";
  const ownerB = "owner-b-test";
  assert.deepEqual(getSarvamKeyStatus(ownerA, "sk_env_123456"), {
    configured: true,
    source: "env",
    masked: "sk_••••3456",
  });
  const saved = setSarvamKey(ownerA, "sk_user_abcdef9876");
  assert.deepEqual(saved, {
    configured: true,
    source: "session",
    masked: "sk_••••9876",
  });
  assert.equal(resolveSarvamKey(ownerA, "sk_env_123456"), "sk_user_abcdef9876");
  assert.equal(resolveSarvamKey(ownerB, "sk_env_123456"), "sk_env_123456");
  assert.equal(clearSarvamKey(ownerA, "sk_env_123456").source, "env");
  assert.equal(resolveSarvamKey(ownerA, ""), "");
});
