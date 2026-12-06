// No `'use client'`: this module exports a hook, not a component, so a directive marks no boundary.

import { useCallback } from 'react';
import { isPlanLimitError, type PlanLimitError } from '@/lib/planLimitError';
import { closePlanLimitWall, openPlanLimitWall } from '@/lib/planLimitWallStore';

/**
 * Opens THE plan-limit wall (`PlanLimitWall`, mounted once by the app layout) for a caught error.
 * This replaces every component's own `useState<PlanLimitError | null>` + `<UpgradeModal>` pair.
 *
 *   const { report } = usePlanLimitWall();
 *   try { … } catch (error) { if (!report(error)) setError(…); }
 *
 * `report` returns true when the error was a plan limit and the wall is showing, so the caller
 * only handles what is NOT one. `onClose` runs once when the wall is dismissed (a redirect the
 * caller wanted after the person has seen why).
 */
export function usePlanLimitWall(options: { onClose?: () => void } = {}) {
  const { onClose } = options;

  const show = useCallback((error: PlanLimitError) => openPlanLimitWall(error, onClose), [onClose]);

  const report = useCallback((error: unknown): boolean => {
    if (!isPlanLimitError(error)) return false;
    openPlanLimitWall(error, onClose);
    return true;
  }, [onClose]);

  return { show, report, close: closePlanLimitWall };
}
