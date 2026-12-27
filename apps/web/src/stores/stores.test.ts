import assert from "node:assert/strict";
import test from "node:test";
import { setReaderPrefsStorageScope, useReaderPrefsStore } from "./useReaderPrefsStore.js";
import { useThemeStore } from "./useThemeStore.js";
import {
  setVoicePrefsStorageScope,
  toWireGlossary,
  useVoiceSettingsStore,
} from "./useVoiceSettingsStore.js";

test("useThemeStore cycles across all 4 editorial themes", () => {
  const store = useThemeStore.getState();
  store.setTheme("parchment");
  assert.equal(useThemeStore.getState().theme, "parchment");
  store.cycleTheme();
  assert.equal(useThemeStore.getState().theme, "sepia");
  store.cycleTheme();
  assert.equal(useThemeStore.getState().theme, "dark");
  store.cycleTheme();
  assert.equal(useThemeStore.getState().theme, "high-contrast");
  store.cycleTheme();
  assert.equal(useThemeStore.getState().theme, "parchment");
});

test("useVoiceSettingsStore manages pronunciation glossary overrides, clamping, and reset", () => {
  const store = useVoiceSettingsStore.getState();
  store.reset();
  store.setPace(99);
  assert.equal(useVoiceSettingsStore.getState().pace, 2.0);
  store.setPace(0.1);
  assert.equal(useVoiceSettingsStore.getState().pace, 0.5);

  store.upsertGlossaryEntry({ term: "Dharma", phonetic: "Dhur-muh" });
  store.upsertGlossaryEntry({ term: "dharma", phonetic: "Dhar-maa", caseSensitive: true });
  assert.equal(useVoiceSettingsStore.getState().glossary.length, 1);
  assert.equal(useVoiceSettingsStore.getState().glossary[0].phonetic, "Dhar-maa");

  store.removeGlossaryEntry("DHARMA");
  assert.equal(useVoiceSettingsStore.getState().glossary.length, 0);

  store.upsertGlossaryEntry({ term: "Karma", phonetic: "Kur-muh" });
  store.reset();
  assert.equal(useVoiceSettingsStore.getState().glossary.length, 0);
  assert.equal(useVoiceSettingsStore.getState().pace, 1.0);
});

test("useReaderPrefsStore clamps fontScale, stores persona, and resets cleanly", () => {
  const store = useReaderPrefsStore.getState();
  store.reset();
  store.setFontScale(2.5);
  assert.equal(useReaderPrefsStore.getState().fontScale, 1.4);
  store.setPersona("devils_advocate");
  assert.equal(useReaderPrefsStore.getState().persona, "devils_advocate");
  store.reset();
  assert.equal(useReaderPrefsStore.getState().persona, "balanced");
  assert.equal(useReaderPrefsStore.getState().fontScale, 1);
});

test("switching storage scope to anon preserves the previous user's persisted glossary and reader prefs", () => {
  const mem = new Map<string, string>();
  const fakeWindow = {
    localStorage: {
      getItem: (k: string) => mem.get(k) ?? null,
      setItem: (k: string, v: string) => {
        mem.set(k, v);
      },
      removeItem: (k: string) => {
        mem.delete(k);
      },
    },
  };
  const prevWindow = (globalThis as { window?: unknown }).window;
  (globalThis as { window?: unknown }).window = fakeWindow;
  try {
    setVoicePrefsStorageScope("user-a");
    setReaderPrefsStorageScope("user-a");
    useVoiceSettingsStore.getState().upsertGlossaryEntry({ term: "Arjuna", phonetic: "Ur-joo-na" });
    useReaderPrefsStore.getState().setPersona("devils_advocate");

    // Simulate logout: switch scope to anon without wiping user-a's persisted key.
    setVoicePrefsStorageScope("anon");
    setReaderPrefsStorageScope("anon");
    assert.equal(useVoiceSettingsStore.getState().glossary.length, 0);
    assert.equal(useReaderPrefsStore.getState().persona, "balanced");

    // Signing back in as user-a restores their glossary & persona.
    setVoicePrefsStorageScope("user-a");
    setReaderPrefsStorageScope("user-a");
    assert.equal(useVoiceSettingsStore.getState().glossary[0]?.term, "Arjuna");
    assert.equal(useReaderPrefsStore.getState().persona, "devils_advocate");
  } finally {
    (globalThis as { window?: unknown }).window = prevWindow;
    setVoicePrefsStorageScope("anon");
    setReaderPrefsStorageScope("anon");
  }
});

test("toWireGlossary maps phonetic to replacement and enforces bounds", () => {
  const wired = toWireGlossary([
    { term: "  Arjuna ", phonetic: " Ur-joo-na ", caseSensitive: true },
    { term: " ", phonetic: "ignored" },
    { term: "x".repeat(81), phonetic: "too-long" },
    { term: "valid", phonetic: "y".repeat(121) },
    { term: "Dharma", phonetic: "Dhur-muh" },
  ]);
  assert.deepEqual(wired, [
    { term: "Arjuna", replacement: "Ur-joo-na", caseSensitive: true },
    { term: "Dharma", replacement: "Dhur-muh" },
  ]);
});

test("useVoiceSettingsStore caps glossary at 100 entries while allowing updates to existing terms", () => {
  const store = useVoiceSettingsStore.getState();
  store.reset();
  for (let i = 0; i < 105; i += 1) {
    store.upsertGlossaryEntry({ term: `term-${i}`, phonetic: `phon-${i}` });
  }
  assert.equal(useVoiceSettingsStore.getState().glossary.length, 100);
  // Updating an existing entry still works at capacity.
  store.upsertGlossaryEntry({ term: "term-0", phonetic: "updated" });
  assert.equal(useVoiceSettingsStore.getState().glossary.length, 100);
  assert.equal(
    useVoiceSettingsStore.getState().glossary.find((e) => e.term === "term-0")?.phonetic,
    "updated"
  );
  store.reset();
});
