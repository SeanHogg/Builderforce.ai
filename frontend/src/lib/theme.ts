import { readLocal, writeLocal } from '@/lib/storage';

/**
 * The colour theme — one reader, one writer, one event.
 *
 * What the person CHOSE is a preference (`light` | `dark` | `system`); what the
 * document SHOWS is always a resolved theme (`light` | `dark`). `system` follows
 * the OS colour scheme live, so the resolved theme can change with no click.
 *
 * `app/ThemeProvider` applies the saved preference after hydration; the toggle
 * button and the account menu's Appearance control change it; all import this.
 */
export type Theme = 'light' | 'dark';
export type ThemePreference = Theme | 'system';

export const THEME_EVENT = 'builderforce-theme-change';
const STORAGE_KEY = 'bf-theme';
const DARK_QUERY = '(prefers-color-scheme: dark)';

/** The pure rule: a fixed choice wins; `system` is whatever the OS prefers. */
export function resolveTheme(preference: ThemePreference, systemPrefersDark: boolean): Theme {
  if (preference === 'system') return systemPrefersDark ? 'dark' : 'light';
  return preference;
}

export function systemPrefersDark(): boolean {
  if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return true;
  return window.matchMedia(DARK_QUERY).matches;
}

/** What the reader chose last time, defaulting to dark. */
export function savedPreference(): ThemePreference {
  const raw = readLocal(STORAGE_KEY);
  return raw === 'light' || raw === 'system' ? raw : 'dark';
}

/** The theme the saved preference resolves to right now. */
export function savedTheme(): Theme {
  return resolveTheme(savedPreference(), systemPrefersDark());
}

/** The theme the document is showing right now. */
export function currentTheme(): Theme {
  return document.documentElement.dataset.theme === 'light' ? 'light' : 'dark';
}

function applyResolved(theme: Theme): void {
  const root = document.documentElement;
  root.dataset.theme = theme;
  root.style.colorScheme = theme;
  window.dispatchEvent(new CustomEvent<Theme>(THEME_EVENT, { detail: theme }));
}

/** Choose a preference: persists it (unless told not to) and shows what it resolves to. */
export function applyPreference(preference: ThemePreference, persist = true): void {
  if (persist) writeLocal(STORAGE_KEY, preference);
  applyResolved(resolveTheme(preference, systemPrefersDark()));
}

/** A fixed light/dark choice — kept for callers that only know the two themes. */
export function applyTheme(theme: Theme, persist = true): void {
  applyPreference(theme, persist);
}

/**
 * While the saved preference is `system`, re-apply when the OS scheme flips.
 * Returns the unsubscribe. A fixed light/dark preference ignores the OS.
 */
export function followSystemTheme(): () => void {
  if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return () => {};
  const query = window.matchMedia(DARK_QUERY);
  const onChange = () => {
    if (savedPreference() === 'system') applyPreference('system', false);
  };
  query.addEventListener('change', onChange);
  return () => query.removeEventListener('change', onChange);
}
