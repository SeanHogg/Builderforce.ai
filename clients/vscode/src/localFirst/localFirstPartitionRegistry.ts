/**
 * WHICH entity types the VSIX store partitions, as DATA (AE-G031, AE-G077). Adding a type to the list is the whole
 * of routing it: the store, its migration of rows already in the main journal (`localFirstPartitionPromotion.ts`)
 * and its loader all read the declared partitions, none branches on a type name.
 *
 *   message               one partition per chat          the chat history
 *   usage                 one partition per chat          the run usage ledger (34k rows on a real store)
 *   project-data-snapshot one partition per project scope the project data cache (31 MB on a real store)
 *
 * The main journal keeps chats, tickets, executions and every other type, plus a stub per partitioned row.
 */

import { MESSAGE_PARTITION, USAGE_PARTITION } from "@seanhogg/builderforce-brain-embedded";
import type { AnyRecordPartition } from "@builderforce/local-first";
import { PROJECT_DATA_PARTITION } from "./projectDataSnapshots";

export const VSIX_PARTITIONS: readonly AnyRecordPartition[] = [MESSAGE_PARTITION, USAGE_PARTITION, PROJECT_DATA_PARTITION];

/**
 * EXPAND/CONTRACT (migrations ship across two pushes). An older VSIX throws `local_first_partition_undeclared` for a
 * type the journal declares partitioned, so persisting the declarations and moving main's rows into partitions
 * (`localFirstPartitionPromotion.ts`), and folding usage into aggregates, must not ship in the same push as the
 * build that can READ and ROUTE a partitioned store. This push is the EXPAND step: it routes every type the journal
 * declares, and does none of that. The CONTRACT push flips this to true once this build has shipped.
 */
export const PARTITION_PROMOTION_ENABLED = false;

/**
 * The partitions this build ACTIVELY partitions (routes writes to, declares in the journal), given the types the loaded
 * journal already declares. Flag on: all of `VSIX_PARTITIONS`. Flag off (the EXPAND step): only `MESSAGE_PARTITION`
 * (every older build knows it) plus any type the journal ALREADY declares, so this build still reads and writes a
 * store a later CONTRACT build wrote, but never makes an older build meet a partition type it lacks. A row of a type
 * that is not active stays an ordinary row in main.
 */
export function activePartitions(
  declaredInJournal: Iterable<string>,
  enabled: boolean = PARTITION_PROMOTION_ENABLED,
): readonly AnyRecordPartition[] {
  if (enabled) return VSIX_PARTITIONS;
  const declared = new Set(declaredInJournal);
  return VSIX_PARTITIONS.filter((partition) => partition === MESSAGE_PARTITION || declared.has(partition.index.entityType as string));
}

/**
 * Usage rows older than this are folded into daily aggregates (`foldUsageBefore`). It is the route report's own
 * window (`REPORT_DAYS` in `models/pipelineRouteReport.ts` is defined AS this), the longest span any reader looks
 * back over row by row.
 */
export const USAGE_RETENTION_DAYS = 30;

/** The cutoff instant of the retention window at `now`. */
export const usageRetentionCutoff = (now: Date): Date => new Date(now.getTime() - USAGE_RETENTION_DAYS * 86_400_000);
