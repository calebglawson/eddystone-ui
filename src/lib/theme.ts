export type Theme = "system" | "light" | "dark";

// index.html reads the same key before first paint; keep the two in step.
const KEY = "eddystone.theme";
const BAR = { light: "#f3f6f6", dark: "#121817" };

export const readTheme = (): Theme => {
  const v = localStorage.getItem(KEY);
  return v === "light" || v === "dark" ? v : "system";
};

export function applyTheme(theme: Theme) {
  if (theme === "system") {
    localStorage.removeItem(KEY);
    delete document.documentElement.dataset.theme;
  } else {
    localStorage.setItem(KEY, theme);
    document.documentElement.dataset.theme = theme;
  }
  // The two theme-color tags are media-matched light and dark; a chosen theme pins both.
  document.querySelectorAll<HTMLMetaElement>('meta[name="theme-color"]').forEach((m) => {
    const scheme = m.media.includes("dark") ? "dark" : "light";
    m.content = BAR[theme === "system" ? scheme : theme];
  });
}
