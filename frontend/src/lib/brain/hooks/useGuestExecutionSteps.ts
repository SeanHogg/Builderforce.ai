import { useCallback, useMemo, useSyncExternalStore } from 'react';
import { readStoredExecutionSteps, useExecutionStepsPreference, writeStoredExecutionSteps } from '@seanhogg/builderforce-brain-embedded';
import { recordedFailure } from '@/lib/reportError';

let storageBlockedReported = false;

/** The browser's storage, or null where it is blocked (the readers and writers report an unreadable or full store themselves). */
function guestStorage(): Storage | null {
  try {
    return typeof window === 'undefined' ? null : window.localStorage;
  } catch (error) {
    // Reported once: the snapshot below is read on every render, and a blocked store stays blocked.
    if (!storageBlockedReported) {
      storageBlockedReported = true;
      recordedFailure('Execution-steps preference: browser storage is blocked', null)(error);
    }
    return null;
  }
}

const listeners = new Set<() => void>();
function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  return () => { listeners.delete(listener); };
}
const readSnapshot = (): boolean | undefined => readStoredExecutionSteps(guestStorage());
/** The server (and the hydrating client render) have no storage, so the preference is unset until the client reads it. */
const readServerSnapshot = (): boolean | undefined => undefined;

/**
 * "Show execution steps" for a visitor with NO account (the guest Brain): the SAME shared preference hook every surface reads
 * (`useExecutionStepsPreference`, default ON), kept in this browser's storage because a guest has no account preference to keep
 * it in. Read after mount so a server-rendered page and its first client render agree.
 */
export function useGuestExecutionSteps() {
  const stored = useSyncExternalStore(subscribe, readSnapshot, readServerSnapshot);
  const save = useCallback((show: boolean) => {
    writeStoredExecutionSteps(guestStorage(), show);
    listeners.forEach((listener) => listener());
  }, []);
  return useExecutionStepsPreference(useMemo(() => ({ value: stored, save }), [stored, save]));
}
