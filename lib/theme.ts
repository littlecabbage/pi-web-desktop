export const THEME_OPTIONS = [
  { id: "auto", label: "settings.themeSystem", scheme: null },
  { id: "light", label: "settings.themeLight", scheme: "light" },
  { id: "mist", label: "settings.themeMist", scheme: "light" },
  { id: "lilac", label: "settings.themeLilac", scheme: "light" },
  { id: "sand", label: "settings.themeSand", scheme: "light" },
  { id: "fjord", label: "settings.themeFjord", scheme: "light" },
  { id: "dark", label: "settings.themeDark", scheme: "dark" },
  { id: "pine", label: "settings.themePine", scheme: "dark" },
  { id: "dusk", label: "settings.themeDusk", scheme: "dark" },
  { id: "ember", label: "settings.themeEmber", scheme: "dark" },
  { id: "slate", label: "settings.themeSlate", scheme: "dark" },
  { id: "rose", label: "settings.themeRose", scheme: "light" },
  { id: "contrast-light", label: "settings.themeContrastLight", scheme: "light" },
  { id: "contrast-dark", label: "settings.themeContrastDark", scheme: "dark" },
  { id: "zenburn", label: "settings.themeZenburn", scheme: "dark" },
] as const;

export type ThemePreference = (typeof THEME_OPTIONS)[number]["id"];
export type ResolvedTheme = Exclude<ThemePreference, "auto">;

export const LIGHT_THEMES: readonly ResolvedTheme[] = THEME_OPTIONS.flatMap((option) => (option.scheme === "light" ? [option.id] : []));
export const DARK_THEMES: readonly ResolvedTheme[] = THEME_OPTIONS.flatMap((option) => (option.scheme === "dark" ? [option.id] : []));

export const FOCUS_THEME_FAMILIES = [
  { id: "zinc", subtitle: "Pure Zinc", label: "settings.themeFamilyZinc", light: "light", dark: "dark" },
  { id: "clay", subtitle: "Warm Clay", label: "settings.themeFamilyClay", light: "sand", dark: "ember" },
  { id: "sage", subtitle: "Forest Sage", label: "settings.themeFamilySage", light: "mist", dark: "pine" },
  { id: "iris", subtitle: "Twilight Iris", label: "settings.themeFamilyIris", light: "lilac", dark: "dusk" },
  { id: "fjord", subtitle: "Fjord Petrol", label: "settings.themeFamilyFjord", light: "fjord", dark: "slate" },
] as const;

export const EXTRA_THEME_IDS = ["rose", "contrast-light", "contrast-dark", "zenburn"] as const;

export const THEME_PAIRS = [
  ["light", "dark"],
  ["mist", "pine"],
  ["lilac", "dusk"],
  ["sand", "ember"],
  ["fjord", "slate"],
  ["contrast-light", "contrast-dark"],
] as const;

export function resolveThemeForMode(current: ResolvedTheme, mode: "light" | "dark"): ResolvedTheme {
  const pair = THEME_PAIRS.find(([light, dark]) => current === light || current === dark);
  if (pair) return mode === "dark" ? pair[1] : pair[0];
  return mode === "dark" ? "dark" : "light";
}

export function isThemePreference(value: unknown): value is ThemePreference {
  return THEME_OPTIONS.some((option) => option.id === value);
}

export function isDarkTheme(theme: ResolvedTheme): boolean {
  return DARK_THEMES.includes(theme);
}

// Apply the saved palette before first paint, including when storage is blocked.
export const THEME_INIT_SCRIPT = `(function(){var t="auto";try{var s=localStorage.getItem("pi-theme");if(${JSON.stringify(THEME_OPTIONS.map((option) => option.id))}.includes(s))t=s}catch(e){}if(t==="auto")t=window.matchMedia("(prefers-color-scheme: dark)").matches?"dark":"light";var r=document.documentElement;r.dataset.theme=t;r.classList.toggle("dark",${JSON.stringify(DARK_THEMES)}.includes(t))})();`;
