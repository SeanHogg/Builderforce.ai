import { useEffect } from 'react';
import type { CanvasSurfaceId } from '@/lib/canvasSurfaces';
import { sendWorkspaceCommand } from '@/lib/workspace/workspaceCommands';
import type { WorkspaceId } from '@/lib/workspace/workspaceId';
import { openAppPanel } from './openAppPanel';

export interface TerminalHotkeyOptions {
  enabled: boolean;
  /** The session app's workspace id, or null while the board has no app. */
  appId: WorkspaceId | null;
  surface: CanvasSurfaceId;
  openApp: () => void;
}

/**
 * Ctrl+` / Cmd+` — the terminal, from any view. On the App surface it toggles the
 * workspace's panel; elsewhere it opens that surface on the terminal. It fires inside
 * text fields too, because the chord types nothing.
 */
export function useTerminalHotkey({ enabled, appId, surface, openApp }: TerminalHotkeyOptions): void {
  useEffect(() => {
    if (!enabled || appId === null) return undefined;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.code !== 'Backquote' || !(event.ctrlKey || event.metaKey) || event.altKey || event.shiftKey) return;
      event.preventDefault();
      if (surface === 'app') sendWorkspaceCommand(appId, { type: 'togglePanel', panel: 'terminal' });
      else openAppPanel(appId, openApp, 'terminal');
    };
    document.addEventListener('keydown', onKeyDown);
    return () => document.removeEventListener('keydown', onKeyDown);
  }, [enabled, appId, surface, openApp]);
}
