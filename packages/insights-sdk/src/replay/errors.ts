/**
 * JavaScript errors as `error` marks (PRD 33 §8 S2).
 *
 * `window` `error` and `unhandledrejection`, through the shared page-error hub
 * (`../shared/pageErrors`) so the error client and the recorder share ONE
 * listener pair. The mark's `label` is the message (≤120 chars); its `key` is
 * `errorFingerprint` (`../shared/stack`): the first stack frame plus the message
 * with digits removed, so "Cannot read 'x' of undefined at row 17" and "… at
 * row 18" from the same line are one issue.
 */

import { REPLAY_STRING_LIMITS, type ReplayMark } from '@builderforce/interaction-contract';
import { subscribePageErrors } from '../shared/pageErrors';
import { errorFingerprint } from '../shared/stack';

export function errorMark(message: string, stack: string | null | undefined, atMs: number): ReplayMark {
  const text = (message || 'Error').trim();
  return {
    kind: 'error',
    key: errorFingerprint(text, stack),
    label: text.slice(0, REPLAY_STRING_LIMITS.markLabel),
    atMs,
  };
}

/** Listen for page errors; returns the unsubscribe. */
export function watchErrors(onError: (message: string, stack?: string) => void): () => void {
  return subscribePageErrors((error) => onError(error.message, error.stack));
}
