import test from "node:test";
import assert from "node:assert/strict";
import {
  clearSarvamKey,
  getSarvamKeyStatus,
  hasSessionSarvamKey,
  resolveSarvamKey,
  setSarvamKey,
} from "./userKeys.js";
import {
  DEFAULT_VOICE_SETTINGS,
  VOICE_OPTIONS,
  resolveVoiceSettings,
  voiceSettingsSchema,
} from "./voiceCatalog.js";
import { chunkTextForPro, stripWavHeaderIfPresent } from "./voiceGateway.js";

test("DEFAULT_VOICE_SETTINGS passes voiceSettingsSchema and catalog shape is complete", () => {
  const parsed = voiceSettingsSchema.safeParse(DEFAULT_VOICE_SETTINGS);
  assert.equal(parsed.success, true);
  assert.equal(VOICE_OPTIONS.models.length, 3);
  assert.equal(VOICE_OPTIONS.languages.length, 11);
  const v4Flash = VOICE_OPTIONS.models.find((m) => m.id === "bulbul:v4-flash");
  assert.equal(v4Flash?.speakers.length, 139);
  assert.equal(new Set(v4Flash?.speakers.map((s) => s.id)).size, 139);
  const v4Pro = VOICE_OPTIONS.models.find((m) => m.id === "bulbul:v4-pro");
  assert.equal(v4Pro?.speakers.length, 120);
  assert.equal(new Set(v4Pro?.speakers.map((s) => s.id)).size, 120);
  assert.equal(v4Pro?.defaultSpeaker, "aparna_en_companion");
  assert.equal(v4Pro?.supportsTemperature, false);
  assert.equal(v4Pro?.supportsCustomSpeaker, true);
  const v3 = VOICE_OPTIONS.models.find((m) => m.id === "bulbul:v3");
  assert.equal(v3?.speakers.length, 37);
  assert.equal(new Set(v3?.speakers.map((s) => s.id)).size, 37);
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

test("session Sarvam keys are owner-isolated, masked safely, and fall back to env", () => {
  const ownerA = "owner-a-test";
  const ownerB = "owner-b-test";
  // Server .env key never leaks prefix/suffix to unauthenticated visitors.
  assert.deepEqual(getSarvamKeyStatus(ownerA, "sk_env_1234567890"), {
    configured: true,
    source: "env",
  });
  // Short session keys (<16 chars) hide all characters.
  assert.deepEqual(setSarvamKey(ownerA, "short12345"), {
    configured: true,
    source: "session",
    masked: "••••",
  });
  const saved = setSarvamKey(ownerA, "sk_user_abcdef9876");
  assert.deepEqual(saved, {
    configured: true,
    source: "session",
    masked: "sk_••••9876",
  });
  assert.equal(hasSessionSarvamKey(ownerA), true);
  assert.equal(hasSessionSarvamKey(ownerB), false);
  assert.equal(resolveSarvamKey(ownerA, "sk_env_1234567890"), "sk_user_abcdef9876");
  assert.equal(resolveSarvamKey(ownerB, "sk_env_1234567890"), "sk_env_1234567890");
  assert.equal(clearSarvamKey(ownerA, "sk_env_1234567890").source, "env");
  assert.equal(resolveSarvamKey(ownerA, ""), "");
});

test("chunkTextForPro splits on word boundaries and keeps abbreviations intact", () => {
  const chunks = chunkTextForPro(
    "Dr. Mill defends liberty. " + "word ".repeat(140),
    120
  );
  assert.ok(chunks.length >= 2);
  for (const chunk of chunks) {
    assert.ok(chunk.length > 0 && chunk.length <= 120);
  }
  assert.ok(chunks[0].startsWith("Dr. Mill"));
  assert.equal(chunkTextForPro("   ").length, 0);
});

test("stripWavHeaderIfPresent strips RIFF/WAVE header and leaves raw PCM intact", () => {
  const rawPcm = Buffer.from([1, 2, 3, 4, 5, 6, 7, 8]);
  assert.deepEqual(stripWavHeaderIfPresent(rawPcm), rawPcm);

  const wavHeader = Buffer.alloc(44);
  wavHeader.write("RIFF", 0, "ascii");
  wavHeader.writeUInt32LE(36 + rawPcm.length, 4);
  wavHeader.write("WAVE", 8, "ascii");
  wavHeader.write("fmt ", 12, "ascii");
  wavHeader.writeUInt32LE(16, 16);
  wavHeader.write("data", 36, "ascii");
  wavHeader.writeUInt32LE(rawPcm.length, 40);
  const combined = Buffer.concat([wavHeader, rawPcm]);
  assert.deepEqual(stripWavHeaderIfPresent(combined), rawPcm);
});

test("voiceSettingsSchema names bulbul:v4-pro properly on invalid speaker IDs", () => {
  const badPro = voiceSettingsSchema.safeParse({
    ...DEFAULT_VOICE_SETTINGS,
    ttsModel: "bulbul:v4-pro",
    speaker: "Bad!",
  });
  assert.equal(badPro.success, false);
  if (!badPro.success) {
    assert.match(badPro.error.issues[0].message, /bulbul:v4-pro/);
  }
});
