import type { CustomGlossaryEntry } from "@book-tale/shared";
import { create } from "zustand";

export interface GlossaryEntry {
  term: string;
  phonetic: string;
  caseSensitive?: boolean;
}

const MAX_GLOSSARY_ENTRIES = 100;
const MAX_TERM_LENGTH = 80;
const MAX_REPLACEMENT_LENGTH = 120;

export function toWireGlossary(entries: readonly GlossaryEntry[]): CustomGlossaryEntry[] {
  const out: CustomGlossaryEntry[] = [];
  for (const entry of entries) {
    if (out.length >= MAX_GLOSSARY_ENTRIES) break;
    const term = entry.term.trim();
    const replacement = entry.phonetic.trim();
    if (!term || !replacement) continue;
    if (term.length > MAX_TERM_LENGTH || replacement.length > MAX_REPLACEMENT_LENGTH) continue;
    out.push({
      term,
      replacement,
      ...(entry.caseSensitive ? { caseSensitive: true } : {}),
    });
  }
  return out;
}

export interface VoicePrefsState {
  languageCode: string;
  pace: number;
  glossary: GlossaryEntry[];
  setLanguageCode: (code: string) => void;
  setPace: (pace: number) => void;
  upsertGlossaryEntry: (entry: GlossaryEntry) => void;
  removeGlossaryEntry: (term: string) => void;
  reset: () => void;
}

const STORAGE_PREFIX = "shruti_voice_prefs_v2";
let activeOwnerScope = "anon";

function storageKey(): string {
  return `${STORAGE_PREFIX}:${activeOwnerScope}`;
}

function loadSnapshot(): { languageCode: string; pace: number; glossary: GlossaryEntry[] } {
  const defaults = { languageCode: "en-IN", pace: 1.0, glossary: [] as GlossaryEntry[] };
  if (typeof window === "undefined") return defaults;
  try {
    const raw = window.localStorage.getItem(storageKey());
    if (!raw) return defaults;
    const parsed = JSON.parse(raw) as Partial<typeof defaults>;
    return {
      languageCode: typeof parsed.languageCode === "string" ? parsed.languageCode : "en-IN",
      pace:
        typeof parsed.pace === "number" && parsed.pace >= 0.5 && parsed.pace <= 2.0
          ? parsed.pace
          : 1.0,
      glossary: Array.isArray(parsed.glossary)
        ? parsed.glossary.filter((e): e is GlossaryEntry =>
            Boolean(e && typeof e.term === "string" && typeof e.phonetic === "string")
          )
        : [],
    };
  } catch {
    return defaults;
  }
}

function persistSnapshot(snapshot: {
  languageCode: string;
  pace: number;
  glossary: GlossaryEntry[];
}) {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(storageKey(), JSON.stringify(snapshot));
  } catch {
    // Ignore storage quota / privacy mode failures.
  }
}

export function setVoicePrefsStorageScope(scope: string): void {
  activeOwnerScope = scope.trim() || "anon";
  useVoiceSettingsStore.setState(loadSnapshot());
}

export const useVoiceSettingsStore = create<VoicePrefsState>((set, get) => ({
  ...loadSnapshot(),
  setLanguageCode(languageCode) {
    const next = { languageCode, pace: get().pace, glossary: get().glossary };
    persistSnapshot(next);
    set({ languageCode });
  },
  setPace(pace) {
    const clamped = Math.max(0.5, Math.min(2.0, Number(pace.toFixed(2))));
    const next = { languageCode: get().languageCode, pace: clamped, glossary: get().glossary };
    persistSnapshot(next);
    set({ pace: clamped });
  },
  upsertGlossaryEntry(entry) {
    const term = entry.term.trim();
    const phonetic = entry.phonetic.trim();
    if (!term || !phonetic) return;
    if (term.length > MAX_TERM_LENGTH || phonetic.length > MAX_REPLACEMENT_LENGTH) return;
    const existing = get().glossary.filter(
      (item) => item.term.toLowerCase() !== term.toLowerCase()
    );
    if (existing.length >= MAX_GLOSSARY_ENTRIES) return;
    const glossary = [
      ...existing,
      { term, phonetic, caseSensitive: Boolean(entry.caseSensitive) },
    ].sort((a, b) => a.term.localeCompare(b.term));
    persistSnapshot({ languageCode: get().languageCode, pace: get().pace, glossary });
    set({ glossary });
  },
  removeGlossaryEntry(term) {
    const glossary = get().glossary.filter(
      (item) => item.term.toLowerCase() !== term.toLowerCase()
    );
    persistSnapshot({ languageCode: get().languageCode, pace: get().pace, glossary });
    set({ glossary });
  },
  reset() {
    const empty = { languageCode: "en-IN", pace: 1.0, glossary: [] as GlossaryEntry[] };
    persistSnapshot(empty);
    set(empty);
  },
}));
