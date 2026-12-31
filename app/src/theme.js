// App accent colour and light/dark theme, chosen on the Settings page and
// persisted locally. The accent swaps --accent/--accent-hover/--accent-soft via a
// `data-accent` attribute; the theme swaps the whole palette via `data-theme`
// (both matched in index.css, and both also set before first paint by the inline
// script in index.html).
// In hue order. Each swatch is that accent's light-mode --accent in index.css.
export const ACCENT_OPTIONS = [
  { key: 'forest', label: 'Forest Green', swatch: '#3e6a4a' },
  { key: 'olive', label: 'Olive', swatch: '#5a6327' },
  { key: 'teal', label: 'Teal', swatch: '#2c6862' },
  { key: 'blue', label: 'Blue', swatch: '#3d5b78' },
  { key: 'slate', label: 'Slate', swatch: '#47525e' },
  { key: 'purple', label: 'Purple', swatch: '#674b80' },
  { key: 'pink', label: 'Pink', swatch: '#94445b' },
  { key: 'burgundy', label: 'Burgundy', swatch: '#6f2c3c' },
  { key: 'red', label: 'Red', swatch: '#913a31' },
  { key: 'orange', label: 'Orange', swatch: '#994b24' },
  { key: 'mustard', label: 'Mustard', swatch: '#795c1b' },
  { key: 'brown', label: 'Brown', swatch: '#4a3024' },
];

const STORAGE_KEY = 'accentColor';
const DEFAULT_ACCENT = 'forest';

export function getAccent() {
  try {
    const stored = localStorage.getItem(STORAGE_KEY);
    return ACCENT_OPTIONS.some((o) => o.key === stored) ? stored : DEFAULT_ACCENT;
  } catch {
    return DEFAULT_ACCENT;
  }
}

export function setAccent(key) {
  document.documentElement.setAttribute('data-accent', key);
  try {
    localStorage.setItem(STORAGE_KEY, key);
  } catch {
    // e.g. private browsing with storage disabled — the attribute still
    // applies for this session, it just won't persist across reloads.
  }
}

export function applyStoredAccent() {
  setAccent(getAccent());
}

// Light is the default: dark mode used to follow the phone automatically and the
// user asked for that to stop, so it only appears when chosen. "Match phone"
// follows the phone's setting live.
export const THEME_OPTIONS = [
  { key: 'light', label: 'Light' },
  { key: 'dark', label: 'Dark' },
  { key: 'system', label: 'Match phone' },
];

const THEME_KEY = 'theme';
const DEFAULT_THEME = 'light';
const darkQuery = typeof window !== 'undefined' && window.matchMedia ? window.matchMedia('(prefers-color-scheme: dark)') : null;

// Browser bar / status bar colour for each resolved theme (matches --bg).
const THEME_COLOR = { light: '#f5ebdc', dark: '#1b1a17' };

export function getTheme() {
  try {
    const stored = localStorage.getItem(THEME_KEY);
    return THEME_OPTIONS.some((o) => o.key === stored) ? stored : DEFAULT_THEME;
  } catch {
    return DEFAULT_THEME;
  }
}

function applyResolvedTheme(choice) {
  const resolved = choice === 'system' ? (darkQuery?.matches ? 'dark' : 'light') : choice;
  document.documentElement.setAttribute('data-theme', resolved);
  document.querySelector('meta[name="theme-color"]')?.setAttribute('content', THEME_COLOR[resolved]);
  window.dispatchEvent(new Event('themechange'));
}

export function setTheme(key) {
  applyResolvedTheme(key);
  try {
    localStorage.setItem(THEME_KEY, key);
  } catch {
    // Same as the accent: applies for this session even if it can't persist.
  }
}

export function applyStoredTheme() {
  applyResolvedTheme(getTheme());
  const recheck = () => {
    if (getTheme() === 'system') applyResolvedTheme('system');
  };
  darkQuery?.addEventListener('change', recheck);
  // Also re-check whenever the app comes back to the foreground: a phone usually
  // switches to dark (e.g. at sunset) while the app is in the background, and
  // that way it can't be missed even if the change event isn't delivered.
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') recheck();
  });
}
