'use client';

/**
 * "Show execution steps" - ONE preference for every Brain surface (PRD 51, D1).
 *
 * Whether each turn's executions (thinking, tool calls, retries, recall/learn) show in a collapsed group above the
 * reply is the person's choice, and it is the SAME choice in the VS Code panel, the web Brain chat and the Canvas dock.
 * This is the one hook that reads it: ON unless the person turned it off. WHERE the choice is kept is a port the
 * surface supplies (the web: the account's Brain preferences; the VS Code webview: its own storage), so the default and
 * the setter are never re-spelled per surface. Diagnostics always carry the steps, whatever this says.
 */

import { useCallback, useMemo } from 'react';
import { errorMessage } from './pageEngines/types';

/** Execution steps are shown until the person turns them off. */
export const DEFAULT_SHOW_EXECUTION_STEPS = true;

/** The surface's storage for the choice: the persisted value (`undefined` = never chosen, or not loaded yet) and its writer. */
export interface ExecutionStepsStore {
  value: boolean | undefined;
  save(show: boolean): void;
}

export interface ExecutionStepsPreference {
  showExecutionSteps: boolean;
  setShowExecutionSteps(show: boolean): void;
}

/** The choice a stored value stands for: only an explicit `false` hides the steps. */
export function resolveShowExecutionSteps(stored: unknown): boolean {
  return typeof stored === 'boolean' ? stored : DEFAULT_SHOW_EXECUTION_STEPS;
}

export function useExecutionStepsPreference(store: ExecutionStepsStore): ExecutionStepsPreference {
  const { value, save } = store;
  const setShowExecutionSteps = useCallback((show: boolean) => save(show), [save]);
  return useMemo(
    () => ({ showExecutionSteps: resolveShowExecutionSteps(value), setShowExecutionSteps }),
    [value, setShowExecutionSteps],
  );
}

/** The key a Web Storage store keeps the choice under (the VS Code webview's and any host without an account). */
export const EXECUTION_STEPS_STORAGE_KEY = 'builderforce:brain:show-execution-steps';

/** Reads the choice from a Web Storage-like object; anything unreadable is "never chosen". */
export function readStoredExecutionSteps(storage: Pick<Storage, 'getItem'> | null | undefined): boolean | undefined {
  try {
    const raw = storage?.getItem(EXECUTION_STEPS_STORAGE_KEY);
    return raw === 'true' ? true : raw === 'false' ? false : undefined;
  } catch (error) {
    reportPreferenceFailure('the stored choice could not be read', error);
    return undefined;
  }
}

/** Writes the choice to a Web Storage-like object. A full or blocked store only costs the persistence (reported, the choice still holds for this session). */
export function writeStoredExecutionSteps(storage: Pick<Storage, 'setItem'> | null | undefined, show: boolean): void {
  try {
    storage?.setItem(EXECUTION_STEPS_STORAGE_KEY, String(show));
  } catch (error) {
    reportPreferenceFailure('the choice could not be saved', error);
  }
}

/**
 * Where the preference store's NON-fatal failures go: an unreadable or full store only costs the persistence, which is
 * exactly why the reason must not vanish. One line per failure - the same shape as `pageEngines/engineFailure.ts`.
 */
function reportPreferenceFailure(what: string, error: unknown): void {
  console.warn(`BuilderForce execution-steps preference: ${what} (${errorMessage(error)})`);
}
