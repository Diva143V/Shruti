import { create } from "zustand";
import { applyTheme, readStoredTheme, type ThemeId, writeStoredTheme } from "../theme";

export interface ThemeState {
  theme: ThemeId;
  setTheme: (theme: ThemeId) => void;
  cycleTheme: () => void;
}

const ORDER: readonly ThemeId[] = ["parchment", "sepia", "dark", "high-contrast"];

export const useThemeStore = create<ThemeState>((set, get) => ({
  theme: readStoredTheme(),
  setTheme(theme) {
    writeStoredTheme(theme);
    set({ theme });
  },
  cycleTheme() {
    const current = get().theme;
    const next = ORDER[(ORDER.indexOf(current) + 1) % ORDER.length];
    writeStoredTheme(next);
    set({ theme: next });
  },
}));

applyTheme(useThemeStore.getState().theme);
