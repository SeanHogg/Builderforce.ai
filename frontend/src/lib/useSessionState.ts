import { useCallback, useState } from 'react';
import { useClientCacheEpoch } from '@/infrastructure/http/useClientCacheEpoch';

/**
 * State read for one workspace and person. Once another takes over it is what `initial` says, from the very render of the
 * switch, and a setter handed out before changes nothing any more. The setter is a new one for each session: an effect that
 * lists it reads again after a switch. `initial` must be the same function on every render (declare it outside the hook).
 */
export function useSessionState<T>(initial: () => T): readonly [T, (next: (was: T) => T) => void] {
  const epoch = useClientCacheEpoch();
  const [held, setHeld] = useState(() => ({ epoch, value: initial() }));
  const set = useCallback((next: (was: T) => T) => setHeld((was) => {
    // A late answer of an earlier session never replaces what a later one holds.
    if (was.epoch > epoch) return was;
    const own = was.epoch === epoch;
    const value = next(own ? was.value : initial());
    return own && Object.is(value, was.value) ? was : { epoch, value };
  }), [epoch, initial]);
  return [held.epoch === epoch ? held.value : initial(), set];
}
