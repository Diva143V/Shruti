import { describe, expect, it } from "vitest";
import { useReaderPrefsStore } from "./useReaderPrefsStore";
import { useThemeStore } from "./useThemeStore";
import { useVoiceSettingsStore } from "./useVoiceSettingsStore";

describe("Zustand v2 stores (Vitest)", () => {
  it("switches themes and resets user-scoped stores", () => {
    useThemeStore.getState().setTheme("dark");
    expect(useThemeStore.getState().theme).toBe("dark");

    useVoiceSettingsStore.getState().upsertGlossaryEntry({
      term: "Sutra",
      phonetic: "Soo-tra",
    });
    expect(useVoiceSettingsStore.getState().glossary).toHaveLength(1);
    useVoiceSettingsStore.getState().reset();
    expect(useVoiceSettingsStore.getState().glossary).toHaveLength(0);

    useReaderPrefsStore.getState().setPersona("sharp_professor");
    expect(useReaderPrefsStore.getState().persona).toBe("sharp_professor");
    useReaderPrefsStore.getState().reset();
    expect(useReaderPrefsStore.getState().persona).toBe("balanced");
  });
});
