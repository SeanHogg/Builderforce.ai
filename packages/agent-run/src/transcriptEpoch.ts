/**
 * The transcript's rewrite epoch: how many times the run's transcript ARRAY was rewritten in place. Rows are only ever appended to
 * it, except by `applyCompaction` (`runContext.ts`), which splices the folded rows in; it bumps the epoch, so a reader that keeps
 * what it already read of the transcript (`policy/tools/selectionInputs.ts` `calledNames`) knows to read it again from the start.
 *
 * Kept per array in a WeakMap: nothing is held for a transcript the run dropped. No `node:*` imports, no DOM.
 */
import type { RunMessage } from "./contract.js";

const epochs = new WeakMap<readonly RunMessage[], number>();

/** The transcript's epoch: 0 until it is first rewritten in place. */
export function transcriptEpoch(messages: readonly RunMessage[]): number {
  return epochs.get(messages) ?? 0;
}

/** The transcript was rewritten in place (its rows replaced, not appended to). */
export function transcriptRewritten(messages: readonly RunMessage[]): void {
  epochs.set(messages, transcriptEpoch(messages) + 1);
}
