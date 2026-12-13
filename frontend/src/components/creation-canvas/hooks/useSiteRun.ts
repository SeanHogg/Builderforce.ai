/*
 * No `'use client'`: a hook, imported only from inside the `CreationCanvas` client boundary.
 */
import { useCallback, useEffect, useMemo } from 'react';
import { clearSiteRun, reportSiteRun, siteRunIsActive, type SiteRunPhase } from '@/lib/workspace/siteRunRegistry';
import { reportBackgroundFailure } from '@/lib/reportError';

export interface SiteRun {
  phase: SiteRunPhase;
  /** Up, or coming up — the state Stop applies to. */
  active: boolean;
  /** THE ONE Play/Stop: Stop while the site is up, Play otherwise. */
  toggle: () => void;
}

/**
 * One site's run state and its ONE Play/Stop.
 *
 * The phase is reported under the site's own id (`siteRunRegistry`) so whatever draws that
 * site — the object panel's header, the running badge on its place in the world — reads it
 * back without owning the run, and two sites never share a phase. The entry is withdrawn when
 * this site's workspace unmounts, so a collapsed site is never shown as running.
 */
export function useSiteRun({ siteId, phase, play, stop }: {
  siteId: string;
  phase: SiteRunPhase;
  play: () => void;
  stop: () => Promise<unknown>;
}): SiteRun {
  useEffect(() => { reportSiteRun(siteId, phase); }, [siteId, phase]);
  useEffect(() => () => clearSiteRun(siteId), [siteId]);
  const active = siteRunIsActive(phase);
  const toggle = useCallback(() => {
    if (!active) { play(); return; }
    stop().catch((error: unknown) => {
      void reportBackgroundFailure({
        title: 'SiteStopFailed',
        message: error instanceof Error ? error.message : String(error),
        level: 'warning',
        context: { siteId },
      });
    });
  }, [active, play, stop, siteId]);
  // Memoized: it is a dependency of the controls the workspace publishes into the panel's header, and a fresh
  // object every render would republish them on every render.
  return useMemo(() => ({ phase, active, toggle }), [phase, active, toggle]);
}
