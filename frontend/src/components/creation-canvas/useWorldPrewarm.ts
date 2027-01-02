import { useEffect, useRef, type FocusEvent } from 'react';
import { BFI_PREWARM_REF, createBfiPrewarmer } from '@seanhogg/builderforce-brain-embedded';
import { readStoredInferenceMode } from '@/lib/localFirst/webInferenceMode';
import { subscribeWorldAuto, worldAutoPreference, worldConsentScope } from '@/lib/localFirst/worldFreeConsent';

const warm = createBfiPrewarmer(async active => {
  const { browserPackCached, browserPageEngines } = await import('@/lib/brain/localFirst');
  if (!active() || !await browserPackCached(BFI_PREWARM_REF)) return null;
  return active() ? browserPageEngines() : null;
});

function idleEligible(projectId: number, scope: string) {
  const connection = (navigator as Navigator & { connection?: { saveData?: boolean } }).connection;
  return !document.hidden && !connection?.saveData && readStoredInferenceMode() === 'hybrid'
    && worldConsentScope(projectId) === scope && worldAutoPreference(projectId) === 'device';
}

/** Earlier than focus only for a saved, explicit This device preference. */
function scheduleIdle(projectId: number) {
  if (!window.requestIdleCallback) return;
  const scope = worldConsentScope(projectId);
  if (!scope || !idleEligible(projectId, scope)) return;
  let cancelled = false;
  const active = () => !cancelled && idleEligible(projectId, scope);
  let pending: number | undefined = window.requestIdleCallback(() => {
    pending = undefined;
    void warm.prepare(active);
  });
  const cancelPending = () => {
    if (pending !== undefined) window.cancelIdleCallback?.(pending);
    pending = undefined;
  };
  const stop = () => {
    cancelled = true;
    cancelPending();
  };
  const unsubscribe = subscribeWorldAuto(() => { if (!active()) stop(); });
  return {
    cancelPending,
    dispose() { stop(); unsubscribe(); },
  };
}

/** A short focus dwell avoids starting work when tabbing through the composer. */
export function useWorldPrewarm(enabled: boolean, projectId: number | null = null) {
  const cancel = useRef<() => void>(undefined);
  const idle = useRef<ReturnType<typeof scheduleIdle>>(undefined);
  const mountProject = useRef(projectId);
  useEffect(() => {
    // Returning to Auto or finishing a run is not another mount.
    if (!enabled || projectId !== mountProject.current) mountProject.current = null;
    if (mountProject.current != null && !cancel.current) idle.current = scheduleIdle(mountProject.current);
    return () => {
      idle.current?.dispose();
      idle.current = undefined;
      cancel.current?.();
      cancel.current = undefined;
    };
  }, [enabled, projectId]);
  return (event: FocusEvent<HTMLElement>) => {
    cancel.current?.();
    const target = event.target;
    if (!enabled || target.tagName !== 'TEXTAREA') return;
    idle.current?.cancelPending();
    cancel.current = warm.focus(target, () => readStoredInferenceMode() !== 'specific');
  };
}
