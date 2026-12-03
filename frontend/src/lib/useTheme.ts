import { useCallback, useEffect, useState } from 'react';
import {
  applyPreference,
  currentTheme,
  savedPreference,
  THEME_EVENT,
  type Theme,
  type ThemePreference,
} from './theme';

/**
 * The live theme choice, and the ways to change it.
 *
 * `lib/theme.ts` owns the DOM write and the broadcast; this is the React read of
 * it. Several controls offer the switch (the header button for signed-out
 * visitors, the account menu's Appearance control), and "subscribe to
 * THEME_EVENT, seed from the document" written twice is two chances for one of
 * them to stop tracking the other.
 *
 * `theme` is what the document SHOWS (resolved); `preference` is what the person
 * CHOSE, which may be `system`. Seeds as dark for the server frame (there is no
 * document to ask) and syncs on mount.
 */
export function useTheme(): {
  theme: Theme;
  preference: ThemePreference;
  setPreference: (preference: ThemePreference) => void;
  toggle: () => void;
} {
  const [theme, setTheme] = useState<Theme>('dark');
  const [preference, setPreferenceState] = useState<ThemePreference>('dark');

  useEffect(() => {
    const sync = (event?: Event) => {
      setTheme(event instanceof CustomEvent ? (event.detail as Theme) : currentTheme());
      setPreferenceState(savedPreference());
    };
    sync();
    window.addEventListener(THEME_EVENT, sync);
    return () => window.removeEventListener(THEME_EVENT, sync);
  }, []);

  const setPreference = useCallback((next: ThemePreference) => applyPreference(next), []);

  const toggle = useCallback(() => {
    applyPreference(currentTheme() === 'light' ? 'dark' : 'light');
  }, []);

  return { theme, preference, setPreference, toggle };
}
