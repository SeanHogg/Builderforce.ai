/**
 * The composer's run-shaping switches that belong to the PERSON, not the chat: Effort
 * and Thinking (persisted globally across webview reloads, like a keyboard layout) and
 * the per-session Browse-the-web toggle.
 *
 * Effort and Thinking are REAL request params — effort sets `max_tokens` and, with
 * Thinking on, the `reasoning.level` intensity. 'balanced' + thinking-off is the neutral
 * default and yields a request identical to having no controls at all.
 */

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  isEffort,
  readStoredExecutionSteps,
  resolveShowExecutionSteps,
  useExecutionStepsPreference,
  writeStoredExecutionSteps,
  type Effort,
} from '@seanhogg/builderforce-brain-embedded';
import { request } from '../bridge/vscodeBridge';
import { readStored, writeStored } from './storage';
import { EFFORT_KEY, THINKING_KEY } from './chatPreferences';

/** This webview's guarded storage (`./storage`) as the Web Storage shape the shared reader/writer take. */
const localSteps = { getItem: readStored, setItem: writeStored };

const reasonOf = (error: unknown): string => (error instanceof Error ? error.message : String(error));

export function useRunShaping() {
  const [effort, setEffortState] = useState<Effort>(() => {
    const stored = readStored(EFFORT_KEY);
    return isEffort(stored) ? stored : 'balanced';
  });
  const setEffort = useCallback((next: Effort) => {
    setEffortState(next);
    writeStored(EFFORT_KEY, next);
  }, []);
  const [thinking, setThinkingState] = useState(() => readStored(THINKING_KEY) === '1');
  const setThinking = useCallback((next: boolean) => {
    setThinkingState(next);
    writeStored(THINKING_KEY, next ? '1' : '0');
  }, []);
  const [webBrowsing, setWebBrowsing] = useState(false);
  // "Show execution steps": the ONE shared preference hook (default ON), kept in the person's ACCOUNT through the host
  // (`executionSteps.get/set` -> `/api/account/brain-preferences`, the value the web chat and the Canvas read). This webview's own
  // storage is only the instant first paint and the fallback for a signed-out / offline person, who has no account value.
  const [storedSteps, setStoredSteps] = useState(() => readStoredExecutionSteps(localSteps));
  /** The person chose in this webview: an account read still in flight must not overwrite it. */
  const chosenHere = useRef(false);
  /** The tail of the account saves: the next save starts only when the previous one has settled. */
  const saveChain = useRef<Promise<void>>(Promise.resolve());  useEffect(() => {
    let live = true;
    request<{ showExecutionSteps?: boolean }>('executionSteps.get')
      .then((saved) => {
        if (!live || chosenHere.current) return;
        // The account stores only an explicit OFF, so a SUCCESSFUL read with no value means ON (the web deleted the
        // key when the person turned steps back on): it overwrites a stale local OFF.
        const show = resolveShowExecutionSteps(saved?.showExecutionSteps);
        setStoredSteps(show);
        writeStoredExecutionSteps(localSteps, show);
      })
      // Only a FAILED read keeps the local choice, and the unread account value is REPORTED, never skipped.
      .catch((error: unknown) => console.warn(`BuilderForce execution-steps preference: the account value could not be read (${reasonOf(error)})`));
    return () => { live = false; };
  }, []);
  const saveSteps = useCallback((show: boolean) => {
    chosenHere.current = true;
    setStoredSteps(show);
    writeStoredExecutionSteps(localSteps, show);
    // Only the changed key goes to the host: a stale panel never overwrites another surface's newer value.
    // Saves are SEQUENCED (each waits for the one before it), so two quick toggles land in order: the last one wins.
    saveChain.current = saveChain.current
      .then(() => request('executionSteps.set', { showExecutionSteps: show }))
      .then(() => undefined)
      .catch((error: unknown) => console.warn(`BuilderForce execution-steps preference: the choice could not be saved to the account (${reasonOf(error)})`));
  }, []);
  const stepsStore = useMemo(() => ({ value: storedSteps, save: saveSteps }), [storedSteps, saveSteps]);
  const { showExecutionSteps, setShowExecutionSteps } = useExecutionStepsPreference(stepsStore);
  // One identity until a switch moves: the composer is memoized on it.
  return useMemo(
    () => ({ effort, setEffort, thinking, setThinking, webBrowsing, setWebBrowsing, showExecutionSteps, setShowExecutionSteps }),
    [effort, setEffort, thinking, setThinking, webBrowsing, showExecutionSteps, setShowExecutionSteps],
  );
}
