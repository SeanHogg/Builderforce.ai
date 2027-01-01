import { useEffect } from 'react';
import { applyPreference } from '@/lib/theme';
import type { InitData } from '../bridge/vscodeBridge';

/**
 * The editor's theme as the canvas's. The canvas declares BOTH themes and treats dark as the default, opting into light via
 * `html[data-theme='light']`, so this is the whole theme bridge. Set the web's own way, which also tells `useTheme`'s readers (the Room
 * design tab's palette); never kept, because the editor's theme decides. A change of it arrives with the next `init`.
 */
export function useEditorTheme(colorTheme: InitData['colorTheme']): void {
  useEffect(() => { applyPreference(colorTheme === 'light' ? 'light' : 'dark', false); }, [colorTheme]);
}
