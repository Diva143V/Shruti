import { Contrast, Moon, Sun, Sunrise } from "lucide-react";
import { useThemeStore } from "../stores/useThemeStore";
import { THEME_OPTIONS, type ThemeId } from "../theme";

const ICONS: Record<ThemeId, typeof Sun> = {
  parchment: Sun,
  sepia: Sunrise,
  dark: Moon,
  "high-contrast": Contrast,
};

export function ThemeSwitcher({ compact = false }: { compact?: boolean }) {
  const theme = useThemeStore((state) => state.theme);
  const setTheme = useThemeStore((state) => state.setTheme);
  const cycleTheme = useThemeStore((state) => state.cycleTheme);

  if (compact) {
    const Icon = ICONS[theme];
    const current = THEME_OPTIONS.find((opt) => opt.id === theme) ?? THEME_OPTIONS[0];
    return (
      <button
        type="button"
        className="header-theme-btn"
        aria-label={`Theme: ${current.label}. Click to switch theme.`}
        title={`Theme: ${current.label} — click to cycle`}
        onClick={cycleTheme}
      >
        <Icon size={16} strokeWidth={1.8} aria-hidden="true" />
        <span className="header-theme-label">{current.label}</span>
      </button>
    );
  }

  return (
    <fieldset className="theme-switcher" style={{ border: 0, padding: 0, margin: 0 }}>
      <legend className="visually-hidden">Reading theme</legend>
      {THEME_OPTIONS.map((option) => {
        const Icon = ICONS[option.id];
        const selected = theme === option.id;
        return (
          <button
            key={option.id}
            type="button"
            aria-pressed={selected}
            className={`theme-switcher-option${selected ? " is-active" : ""}`}
            onClick={() => setTheme(option.id)}
          >
            <Icon size={15} aria-hidden="true" />
            <span>
              <strong>{option.label}</strong>
              <small>{option.description}</small>
            </span>
          </button>
        );
      })}
    </fieldset>
  );
}
