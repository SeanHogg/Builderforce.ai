// No `'use client'`: this module exports a hook, not a component, so a directive marks no boundary (the `domainExtras.tsx` rule).

import { useCallback, useInsertionEffect, useMemo, useRef, useState } from 'react';
import { navigatePreview } from '@/lib/visualEditor';
import type { IconName } from '@/components/ui/Icon';
import type { WorkspaceId } from '@/lib/workspace/workspaceId';
import type { PointAndEdit } from './usePointAndEdit';
import type { PreviewPhase } from './useWorkspaceRun';

/**
 * How a project type frames its preview:
 * - `frame`  a web page, resizable to desktop / tablet / phone widths
 * - `bezel`  a phone app, always in the device simulator (it has its own controls)
 * - `both`   one codebase shipped as web and phone: phone width uses the simulator
 */
export type PreviewFraming = 'frame' | 'bezel' | 'both';

export type PreviewSize = 'desktop' | 'tablet' | 'phone';

export const PREVIEW_SIZES: ReadonlyArray<{ id: PreviewSize; icon: IconName; width: string }> = [
  { id: 'desktop', icon: 'monitor', width: '100%' },
  { id: 'tablet', icon: 'tablet', width: '820px' },
  { id: 'phone', icon: 'mobile', width: '390px' },
];

/** The preview's browser-like chrome — address, restart, Select to edit, device size — as plain state. */
export interface PreviewChrome {
  projectId: WorkspaceId;
  projectName: string;
  url: string | undefined;
  phase: PreviewPhase;
  runnable: boolean;
  framing: PreviewFraming;
  hasAgents: boolean;
  size: PreviewSize;
  setSize: (size: PreviewSize) => void;
  /** Select to edit is armed. */
  armed: boolean;
  arm: (armed: boolean) => void;
  back: () => void;
  forward: () => void;
  restart: () => void;
  /** The phone simulator frames the preview instead of a page. */
  bezel: boolean;
  starting: boolean;
}

/**
 * The preview chrome's state, lifted out of the pane so it can be drawn where the host wants it: inline above the
 * preview (Studio), or in the object panel's header (the canvas) — one toolbar either way, never both. The result
 * only changes when a plain value does (callbacks read the latest `edit` and `onRestart` through a ref), so a
 * host that publishes the toolbar into a header does not republish on every render.
 */
export function usePreviewChrome({ projectId, projectName, url, phase, runnable, onRestart, edit, framing, hasAgents = false }: {
  projectId: WorkspaceId;
  projectName: string;
  url: string | undefined;
  phase: PreviewPhase;
  runnable: boolean;
  onRestart: () => void;
  edit: PointAndEdit;
  framing: PreviewFraming;
  hasAgents?: boolean;
}): PreviewChrome {
  const [size, setSize] = useState<PreviewSize>('desktop');
  const latest = useRef({ onRestart, edit });
  useInsertionEffect(() => { latest.current = { onRestart, edit }; });
  const arm = useCallback((next: boolean) => latest.current.edit.arm(next), []);
  const back = useCallback(() => navigatePreview(latest.current.edit.frameRef.current, 'back'), []);
  const forward = useCallback(() => navigatePreview(latest.current.edit.frameRef.current, 'forward'), []);
  const restart = useCallback(() => latest.current.onRestart(), []);
  const armed = edit.armed;
  const bezel = framing === 'bezel' || (framing === 'both' && size === 'phone');
  const starting = phase === 'starting';
  return useMemo(() => ({
    projectId, projectName, url, phase, runnable, framing, hasAgents, size, setSize, armed, arm, back, forward, restart, bezel, starting,
  }), [projectId, projectName, url, phase, runnable, framing, hasAgents, size, armed, arm, back, forward, restart, bezel, starting]);
}

/** How a project type frames its preview — decided once, for the chrome and the pane alike. */
export function previewFramingFor(modalityDef: { center: string; enableMobilePreview?: boolean }): PreviewFraming {
  return modalityDef.center === 'device' ? 'bezel' : modalityDef.enableMobilePreview ? 'both' : 'frame';
}
