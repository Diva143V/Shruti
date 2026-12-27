export type ThemeId = "parchment" | "sepia" | "dark" | "high-contrast";

export interface ThemeOption {
  id: ThemeId;
  label: string;
  description: string;
}

export const THEME_OPTIONS: readonly ThemeOption[] = [
  { id: "parchment", label: "Parchment", description: "Warm editorial paper (default)" },
  { id: "sepia", label: "Warm Sepia", description: "Soft aged-book tint for long reading" },
  { id: "dark", label: "Ink Dark", description: "Low-glare charcoal and warm cream ink" },
  { id: "high-contrast", label: "High Contrast", description: "OLED black with maximum contrast" },
];

const THEME_STORAGE_KEY = "shruti_theme_v1";
const VALID_THEMES = new Set<string>(THEME_OPTIONS.map((opt) => opt.id));

export function readStoredTheme(): ThemeId {
  if (typeof window === "undefined") return "parchment";
  try {
    const raw = window.localStorage.getItem(THEME_STORAGE_KEY);
    return raw && VALID_THEMES.has(raw) ? (raw as ThemeId) : "parchment";
  } catch {
    return "parchment";
  }
}

export function applyTheme(theme: ThemeId): void {
  if (typeof document === "undefined") return;
  document.documentElement.setAttribute("data-theme", theme);
}

export function writeStoredTheme(theme: ThemeId): void {
  applyTheme(theme);
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(THEME_STORAGE_KEY, theme);
  } catch {
    // Ignore storage quota / privacy mode failures.
  }
}
