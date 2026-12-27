/**
 * standardsFails — the engineering standards one cell failed (docs/specs/engineering-standards.md §2.5 item 3), read from the
 * ledger each repeat carried (`BenchRun.standards`, measured by `standardsScope.ts`). It counts the rows whose verdict is `fail`. INFORMATIONAL: it adds no
 * consistency finding, no budget and no gate, and it is not part of any fingerprint. Pure.
 */

import type { StandardsLedgerRow } from "@builderforce/agent-tools/run-delta";
import type { BenchRun } from "./contract.js";

/** A cell's failed standards: how many, and which (first-seen order). */
export interface CellStandardsFails {
  standardsFails: number;
  standardsFailed: string[];
}

/** The ids of a ledger's rows whose verdict is `fail`, in ledger order. */
export const failedStandardIds = (ledger: readonly StandardsLedgerRow[]): string[] =>
  ledger.filter((row) => row.verdict === "fail").map((row) => row.id);

/**
 * Every standard that failed in ANY repeat (as with waste, a failure in any repeat is reported), each once, in first-seen order.
 * Undefined when no repeat carried a ledger (a surface that stores no run-delta summary, a record written before the field
 * existed): "not measured" is never reported as 0.
 */
export function cellStandardsFails(runs: readonly Pick<BenchRun, "standards">[]): CellStandardsFails | undefined {
  const ledgers = runs.flatMap((run) => (run.standards ? [run.standards] : []));
  if (ledgers.length === 0) return undefined;
  const standardsFailed = [...new Set(ledgers.flatMap(failedStandardIds))];
  return { standardsFails: standardsFailed.length, standardsFailed };
}
