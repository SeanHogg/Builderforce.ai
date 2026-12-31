import { useCallback } from 'react';
import { useLatestRef } from '@/components/creation-canvas/hooks/useLatestRef';

/**
 * A callback that never changes identity and always runs the LATEST committed closure: for an object made
 * once that calls back into the component. An effect's own callback is `useEffectEvent`, which is this one
 * under the name (and the lint rules) React gives that narrower use.
 */
export function useLatestCallback<A extends unknown[], R>(fn: (...args: A) => R): (...args: A) => R {
  const latest = useLatestRef(fn);
  return useCallback((...args: A) => latest.current(...args), [latest]);
}
