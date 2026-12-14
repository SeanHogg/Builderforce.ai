/**
 * Which workspace VIEW is open, and how to open one (`lib/workspaceViews.ts`).
 *
 * No 'use client' directive: hooks, imported only from inside the `CreationCanvas` client
 * boundary.
 *
 * The view bar, the composer's next steps and the arc's stage jump all ask the same two
 * questions — "which tab is lit" and "open this one" — so both answers live here once.
 * A view is a surface plus (for the app's three readings) the reading to open on; the
 * reading rides `useReadingRequest`, the one path whether the App surface is already
 * mounted or is about to be.
 */
import { useCallback } from 'react';
import type { CanvasSurfaceId } from '@/lib/canvasSurfaces';
import { viewForSurface, workspaceViewDefinition, type WorkspaceViewId } from '@/lib/workspaceViews';
import { useContributedSurfaceActions, useReadingRequest } from '../canvasSurfaceActions';

/** The lit tab for `surface`, or null when the open surface is not one of the six views. */
export function useActiveWorkspaceView(surface: CanvasSurfaceId): WorkspaceViewId | null {
  const { readings } = useContributedSurfaceActions();
  const { requested } = useReadingRequest();
  // A pressed-but-not-yet-applied reading wins over the one the surface last reported, so
  // the tab moves the instant it is pressed rather than a render later.
  return viewForSurface(surface, requested ?? readings?.active ?? null);
}

/** Open a view: the surface it shows, and the reading the App surface should land on. */
export function useSelectWorkspaceView(setSurface: (surface: CanvasSurfaceId, target?: string | null, origin?: CanvasSurfaceId) => void, surface: CanvasSurfaceId): (view: WorkspaceViewId) => void {
  const { request } = useReadingRequest();
  return useCallback((view) => {
    const def = workspaceViewDefinition(view);
    if (def.reading) request(def.reading);
    if (surface !== def.surface) setSurface(def.surface, null, def.surface === 'app' ? surface : undefined);
  }, [request, setSurface, surface]);
}
