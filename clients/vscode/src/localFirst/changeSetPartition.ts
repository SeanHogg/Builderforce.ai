import { defineRecordIndex, defineRecordPartition } from "@builderforce/local-first";
import { changeSetRunId } from "../run/changeSetRecords";

/**
 * `change-set` rows (the per-repository records AND the lifecycle rows) grouped by the run that made them. Readers
 * scan every run unbounded (`chatChangedFiles`, `changeSetReader`), so a long store keeps them all: one partition per
 * run lets a read name its run and load only that.
 *
 * EXPAND ONLY: this build can READ and ROUTE the partition when the journal already declares it, but does NOT declare it
 * itself (`EXPAND_ONLY_PARTITIONS` in `localFirstPartitionRegistry.ts`). THE NEXT PUSH FLIPS IT: it moves the type into
 * `VSIX_PARTITIONS`, after this build has shipped, so an older build never meets a type it cannot route.
 */
const runOf = (row: { id: string; payload: unknown }): string =>
  changeSetRunId({ id: row.id, runId: (row.payload as { runId?: string } | null)?.runId }) || "unattributed";

export const CHANGE_SETS_BY_RUN = defineRecordIndex<unknown>("change-set", "vscode.changeSet.run", runOf);
export const CHANGE_SET_PARTITION = defineRecordPartition<unknown>({ index: CHANGE_SETS_BY_RUN, homeOf: runOf });
