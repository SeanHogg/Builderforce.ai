/**
 * standardsScope — how one bench run's engineering-standards ledger (docs/specs/engineering-standards.md §2.5 item 3) reaches its
 * record without touching the driver kit or a driver: the suite runner opens a scope around `driver.start`
 * ({@link runStandardsScope}), and the kit's workdir, when it is disposed inside that scope, measures itself into it
 * ({@link recordWorkdirStandards}). Light on purpose: the measurement (`workdirStandards.ts`, run-delta) is loaded only when a
 * workdir is disposed inside an open scope, so a workdir disposed outside a suite run, and a run that opened none, cost nothing.
 * Node-only (`benchWorkdir.dispose` loads it lazily).
 *
 * Informational: a measurement failure is reported and leaves the run without a ledger; it never fails the run.
 */

import { AsyncLocalStorage } from "node:async_hooks";
import type { StandardsLedgerRow } from "@builderforce/agent-tools/run-delta";
import { messageOf } from "./errors.js";

/** What one run's scope saw: the ledger measured on the workdir disposed in it, if any. */
interface RunStandards {
  ledger?: StandardsLedgerRow[];
}

const runScope = new AsyncLocalStorage<RunStandards>();

/**
 * Measure the disposing workdir (`root`, a copy of `fixtureRoot`) into the current run's scope; none open ⇒ nothing to do. A
 * failure is reported and leaves the run without a ledger. Never throws.
 */
export async function recordWorkdirStandards(fixtureRoot: string, root: string): Promise<void> {
  const current = runScope.getStore();
  if (!current) return;
  try {
    current.ledger = await (await import("./workdirStandards.js")).workdirLedger(fixtureRoot, root);
  } catch (error) {
    // error-logging: informational measurement; reported here, and the run keeps no ledger rather than failing.
    console.error(`[pipeline-bench] the run's engineering-standards ledger could not be measured in ${root}: ${messageOf(error)}`);
  }
}

/** One run's scope: `run` the driver inside it, then read its `ledger`. */
export interface RunStandardsScope {
  run<T>(start: () => Promise<T>): Promise<T>;
  /**
   * The run's ledger, measured on the workdir it disposed. Undefined when nothing was measured: the run opened no workdir (the
   * cell reads "not measured", never 0 fails), or its measurement failed (reported when it failed).
   */
  ledger(): StandardsLedgerRow[] | undefined;
}

export function runStandardsScope(): RunStandardsScope {
  const state: RunStandards = {};
  return {
    run: (start) => runScope.run(state, start),
    ledger: () => state.ledger,
  };
}
