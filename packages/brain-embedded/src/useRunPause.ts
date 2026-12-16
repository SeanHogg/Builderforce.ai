'use client';

import { useMemo } from 'react';
import { canHoldRun, setRunPaused } from './runStore/runPause';
import type { RunKey } from './runStore/runTypes';
import { useRunSnapshot } from './useRunSnapshot';

/** What a Pause / Resume control renders and calls: the run's held state and the ONE toggle. */
export interface RunPauseControl {
  paused: boolean;
  toggle(): void;
}

/**
 * The Pause / Resume control of one run, for every surface that shows its Stop (the composer beside Stop, a run's own bar):
 * undefined unless a kernel run is live on `key` that this process can hold (`snapshot.pausable`) or it is held now. Every
 * host calls the SAME verbs (`setRunPaused` → `pauseRun` / `resumeRun`); the editor's webview reaches its host through the
 * run driver.
 */
export function useRunPause(key: RunKey | null): RunPauseControl | undefined {
  const snapshot = useRunSnapshot(key);
  const paused = snapshot.paused === true;
  // `useRunSnapshot` re-renders on every change of the run, so the shared rule is re-read with it.
  const offered = canHoldRun(key);
  return useMemo(() => (offered ? { paused, toggle: () => { setRunPaused(key!, !paused); } } : undefined), [offered, paused, key]);
}
