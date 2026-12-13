/*
 * No `'use client'`: a hook, imported only by `CanvasAppWorkspace`, inside the
 * `CreationCanvas` client boundary.
 */
import { useEffect } from 'react';
import type { WorkspaceReading } from '@/lib/workspaceViews';
import { useReadingRequest } from './canvasSurfaceActions';

/**
 * Apply the reading a view tab asked the App surface to open on (Preview · Code · Data), then
 * clear the request. The tab can be pressed before this surface is mounted (Board → Code), so
 * the ask is held in the surface-actions context and the workspace answers it here, once it
 * exists — the same single path when it was already open. A reading this app cannot show (a
 * local app has no Data) is dropped rather than held, so it cannot fire on a later app.
 */
export function useApplyRequestedReading(available: readonly WorkspaceReading[], select: (reading: WorkspaceReading) => void, enabled = true): void {
  const { requested, request } = useReadingRequest();
  useEffect(() => {
    // A site that stays mounted behind the one on screen leaves the request to the one shown.
    if (!enabled || !requested) return;
    if (available.includes(requested)) select(requested);
    request(null);
  }, [available, enabled, request, requested, select]);
}
