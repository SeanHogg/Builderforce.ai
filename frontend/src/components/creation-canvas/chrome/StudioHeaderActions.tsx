// No 'use client' directive: rendered only inside the `CreationCanvas` client boundary.
import type { ReactNode } from 'react';
import { canvasChromeShows } from '@/lib/canvasChrome';
import type { WorkspaceId } from '@/lib/workspace/workspaceId';
import { useTerminalHotkey } from './useTerminalHotkey';
import { CanvasRunButton } from './CanvasRunButton';
import { CanvasSaveChip } from './CanvasSaveChip';
import { StudioPeople, type StudioPeopleProps } from './StudioPeople';

export interface StudioHeaderActionsProps {
  people: StudioPeopleProps;
  /** The App surface would have something to open. */
  runnableApp: boolean;
  openApp: () => void;
  /** An embedding host owns persistence, so it is offered no "saved in this browser" chip. */
  hosted: boolean;
  makeItReal: ReactNode;
  /** Ctrl+` — the session app's workspace id (null without one), and whether this stage takes keys. */
  terminal: { appId: WorkspaceId | null; enabled: boolean };
}

/** The header's right cluster: people, Run, where the board is saved, and the doors out. */
export function StudioHeaderActions({ people, runnableApp, openApp, hosted, makeItReal, terminal }: StudioHeaderActionsProps) {
  const { surface, collapsed } = people;
  // Mounted with the header, so it is the desktop's chord and exists once.
  useTerminalHotkey({ appId: terminal.appId, enabled: terminal.enabled && !hosted, surface, openApp });
  return <>
    <StudioPeople {...people} />
    {/* Only on the board, and only when the App surface has something to open: a surface
        that runs contributes its own Run. */}
    {surface === 'graph' && runnableApp && canvasChromeShows('actions', collapsed) && <CanvasRunButton onRun={openApp} />}
    {!hosted && <CanvasSaveChip />}
    {canvasChromeShows('handoff', collapsed) && makeItReal}
  </>;
}
