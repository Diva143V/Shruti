import type { SocraticPersonaId } from "@book-tale/shared";
import { create } from "zustand";

export interface ReaderPrefsState {
  fontScale: number;
  persona: SocraticPersonaId;
  setFontScale: (scale: number) => void;
  setPersona: (persona: SocraticPersonaId) => void;
  reset: () => void;
}

const STORAGE_PREFIX = "shruti_reader_prefs_v2";
let activeOwnerScope = "anon";

function storageKey(): string {
  return `${STORAGE_PREFIX}:${activeOwnerScope}`;
}

function loadPrefs(): { fontScale: number; persona: SocraticPersonaId } {
  const defaults = { fontScale: 1, persona: "balanced" as SocraticPersonaId };
  if (typeof window === "undefined") return defaults;
  try {
    const raw = window.localStorage.getItem(storageKey());
    if (!raw) return defaults;
    const parsed = JSON.parse(raw) as Partial<typeof defaults>;
    const fontScale =
      typeof parsed.fontScale === "number" && parsed.fontScale >= 0.85 && parsed.fontScale <= 1.4
        ? parsed.fontScale
        : 1;
    const persona =
      typeof parsed.persona === "string" ? (parsed.persona as SocraticPersonaId) : "balanced";
    return { fontScale, persona };
  } catch {
    return defaults;
  }
}

function savePrefs(prefs: { fontScale: number; persona: SocraticPersonaId }) {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(storageKey(), JSON.stringify(prefs));
  } catch {
    // Ignore storage quota failures.
  }
}

export function setReaderPrefsStorageScope(scope: string): void {
  activeOwnerScope = scope.trim() || "anon";
  useReaderPrefsStore.setState(loadPrefs());
}

export const useReaderPrefsStore = create<ReaderPrefsState>((set, get) => ({
  ...loadPrefs(),
  setFontScale(fontScale) {
    const clamped = Math.max(0.85, Math.min(1.4, Number(fontScale.toFixed(2))));
    savePrefs({ fontScale: clamped, persona: get().persona });
    set({ fontScale: clamped });
  },
  setPersona(persona) {
    savePrefs({ fontScale: get().fontScale, persona });
    set({ persona });
  },
  reset() {
    const empty = { fontScale: 1, persona: "balanced" as SocraticPersonaId };
    savePrefs(empty);
    set(empty);
  },
}));
