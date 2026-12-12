/**
 * Where a chat's full dialogue lives on disk, for the diagnostics report. The store is partitioned (v4) exactly
 * when it is given partitions (`durableLocalFirstStore.ts`), and `createVsCodeLocalFirstStore` always gives it
 * `VSIX_PARTITIONS`: a chat's message rows are then in their own `message.<chatId>.<generation>.journal` inside
 * the partitions directory, NOT in the v3 journal (which stops being written once v4 is cut from it).
 */

import * as nodePath from "node:path";
import type { AnyRecordPartition } from "@builderforce/local-first";
import { JOURNAL_FILE } from "./localFirstJournalIo";
import { PARTITIONS_DIR } from "./localFirstPartitionNames";
import { VSIX_PARTITIONS } from "./localFirstPartitionRegistry";

export function chatHistoryLocation(directory: string, partitions: readonly AnyRecordPartition[] = VSIX_PARTITIONS): string {
  return nodePath.join(directory, partitions.length > 0 ? PARTITIONS_DIR : JOURNAL_FILE);
}
