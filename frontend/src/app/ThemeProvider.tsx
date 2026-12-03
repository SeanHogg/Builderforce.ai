'use client';

import { useEffect } from 'react';
import { applyTheme, followSystemTheme, savedTheme } from '@/lib/theme';

/**
 * ThemeProvider — applies the saved theme immediately after hydration so the
 * page never flashes the wrong one, and keeps a `system` preference in step with
 * the OS. Renders nothing; the visible controls are `components/ThemeToggleButton`
 * and the account menu's Appearance control.
 */
export default function ThemeProvider() {
  useEffect(() => {
    applyTheme(savedTheme(), false);
    return followSystemTheme();
  }, []);

  return null;
}
