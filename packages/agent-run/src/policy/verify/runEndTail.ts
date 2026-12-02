/**
 * policy/verify/runEndTail.ts — the ONE verify → record → remember sequence a run's end performs.
 *
 * Two hosts used to spell it out for themselves, each in its own order: the cloud run's tail
 * (`verifyRunWork`, then the timeline rows, then the memory commit) and the @-reply (`runVerifyPhase`,
 * the rows, the policy phase, then the memory commit). The ORDER is the policy and lives here; what each
 * step DOES stays with the host, through three ports - the host's verification, its audit/state
 * bookkeeping for a verdict, and its memory write.
 *
 * The contract, for every host:
 *   1. `verify` runs first. It returns the outcome, or `undefined` when no verification applies (a cancelled run).
 *   2. `recordEvents` runs only when there is an outcome, and BEFORE the memory is committed.
 *   3. `commitMemory` ALWAYS runs - a verify verdict of "failed" (`mayFinish: false`) never withholds what the run learned
 *      - and is handed the one-line verdict (`describeVerifyOutcome`) when a verification ran.
 *
 * No step is swallowed here: an error a port throws reaches the caller, which owns what a failed tail means
 * (a cloud run's verify errors surface; a chat reply's whole tail is best-effort).
 *
 * No `node:*` imports, no DOM.
 */

import type { InRunVerifyOutcome } from "./inRunVerify.js";
import { describeVerifyOutcome } from "./runEndMemory.js";

/** What the host brings to the run-end tail. */
export interface RunEndTailPorts {
  /** The host's verification of this run's work; `undefined` when none applies. */
  verify(): Promise<InRunVerifyOutcome | undefined> | InRunVerifyOutcome | undefined;
  /** Record the verdict (timeline rows, tally, policy phase). Called only when `verify` produced an outcome. */
  recordEvents(outcome: InRunVerifyOutcome): Promise<void> | void;
  /** Commit what the run learned. `verifyNote` is the verdict's one-line summary when a verification ran. */
  commitMemory(verifyNote: string | undefined): Promise<void> | void;
}

/** Verify, record the verdict, then remember - in that order, always remembering. Returns the verdict (if any). */
export async function runEndTail(ports: RunEndTailPorts): Promise<InRunVerifyOutcome | undefined> {
  const outcome = await ports.verify();
  if (outcome) await ports.recordEvents(outcome);
  await ports.commitMemory(outcome ? describeVerifyOutcome(outcome) : undefined);
  return outcome;
}
