// No `'use client'`: this module exports a hook, not a component, so a directive marks no boundary (the `domainExtras.tsx` rule).

import { useCallback, useRef } from 'react';

/**
 * The newest run wins. Call the returned function when a load starts; it answers `superseded()`, true once
 * a later run has started. Asked after each await, it keeps a slow answer for the workspace, role or
 * selection just left from overwriting the current one. The function is stable across renders.
 */
export function useNewestRun(): () => () => boolean {
  const newest = useRef(0);
  return useCallback(() => {
    const run = ++newest.current;
    return () => run !== newest.current;
  }, []);
}
