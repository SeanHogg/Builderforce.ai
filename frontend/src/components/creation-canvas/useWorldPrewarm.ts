import { useEffect, useRef, type FocusEvent } from 'react';
import { isServableLocalModel } from '@seanhogg/builderforce-local-inference';
import { readStoredInferenceMode } from '@/lib/localFirst/webInferenceMode';
import { subscribeWorldAuto, worldAutoPreference, worldConsentScope } from '@/lib/localFirst/worldFreeConsent';

const DEFAULT_PACK = 'local/bfi/bonsai-1.7b-q1_0';
let preparing = false;
let retryAt = 0;

/** With no prompt yet, avoid guessing between multiple eligible models. */
async function prepare(active: () => boolean) {
  if (preparing || Date.now() < retryAt || !active()) return;
  preparing = true;
  try {
    const { browserPackCached, browserPageEngines } = await import('@/lib/brain/localFirst');
    if (!active() || !await browserPackCached(DEFAULT_PACK)) return;
    if (!active()) return;
    const engines = browserPageEngines();
    if (!engines.prewarm) return;
    const candidates = (await engines.probe()).filter(p => p.reachable)
      .flatMap(p => p.models.filter(isServableLocalModel));
    if (!active() || candidates.length !== 1 || candidates[0]?.ref !== DEFAULT_PACK) return;
    // The worker skips a busy queue or another resident. Let a submitted turn reuse
    // a load already in progress instead of aborting it and loading the file twice.
    await engines.prewarm(DEFAULT_PACK, undefined, { primeGpu: true });
    retryAt = Date.now() + 60_000;
  } catch {
    // Speculation must never surface a run error or trigger a gateway fallback.
    retryAt = Date.now() + 10_000;
  } finally {
    preparing = false;
  }
}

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
    void prepare(active);
  });
  const cancelPending = () => {
    if (pending !== undefined) window.cancelIdleCallback(pending);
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
    let cancelled = false;
    const active = () => !cancelled && !document.hidden && document.activeElement === target
      && readStoredInferenceMode() !== 'specific';
    const timer = window.setTimeout(() => { void prepare(active); }, 180);
    cancel.current = () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  };
}
