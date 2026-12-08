import { useCallback, useEffect, useMemo, useState } from 'react';
import { readStoredExecutionSteps, useExecutionStepsPreference, writeStoredExecutionSteps } from '@seanhogg/builderforce-brain-embedded';

/** The browser's storage, or null where it is blocked (the readers and writers report an unreadable or full store themselves). */
function guestStorage(): Storage | null {
  try {
    return typeof window === 'undefined' ? null : window.localStorage;
  } catch (error) {
    console.warn(`BuilderForce execution-steps preference: browser storage is blocked (${error instanceof Error ? error.message : String(error)})`);
    return null;
  }
}

/**
 * "Show execution steps" for a visitor with NO account (the guest Brain): the SAME shared preference hook every surface reads
 * (`useExecutionStepsPreference`, default ON), kept in this browser's storage because a guest has no account preference to keep
 * it in. Read after mount so a server-rendered page and its first client render agree.
 */
export function useGuestExecutionSteps() {
  const [stored, setStored] = useState<boolean | undefined>(undefined);
  useEffect(() => { setStored(readStoredExecutionSteps(guestStorage())); }, []);
  const save = useCallback((show: boolean) => {
    setStored(show);
    writeStoredExecutionSteps(guestStorage(), show);
  }, []);
  return useExecutionStepsPreference(useMemo(() => ({ value: stored, save }), [stored, save]));
}
