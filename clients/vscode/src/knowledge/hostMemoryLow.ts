/**
 * What a caller of the host heap gate (`hostHeapBudget.ts`) tells the person when it refuses: the error with the code
 * `host_memory_low` and the wording through `vscode.l10n`. A review start throws it into the failure path every review failure
 * takes (`logReviewFailure`); the host-built pack load throws it as the load's error (an ordinary view load is built in the
 * graph worker and is never gated). Background callers defer and say so in the index status ({@link memoryDeferralNote}).
 */

import * as vscode from "vscode";
import { byteSizeText } from "../shared/byteSizeText";
import { admitHeavy, admitHeavyResampled, type Admission } from "./hostHeapBudget";
import type { IndexLevelStatus } from "./indexLevels";

export class HostMemoryLow extends Error {
  readonly code = "host_memory_low";
  constructor(readonly usedBytes: number, readonly budgetBytes: number) {
    super(vscode.l10n.t(
      "The editor is low on memory ({0} in use of {1} allowed), so this was not started. Reload the window to free memory, then try again.",
      byteSizeText(usedBytes), byteSizeText(budgetBytes),
    ));
    this.name = "HostMemoryLow";
  }
}

/** The error of a refusal; undefined when the operation was admitted. */
export function refusalOf(admission: Admission): HostMemoryLow | undefined {
  return admission.admitted ? undefined : new HostMemoryLow(admission.usedBytes, admission.budgetBytes);
}

/** Asks the gate for `op`; throws {@link HostMemoryLow} when the host has no heap for it. */
export function assertHostMemory(op: string): void {
  const refused = refusalOf(admitHeavy(op));
  if (refused) throw refused;
}

/** The same for an async caller: re-reads the heap once after a short wait before it refuses (`admitHeavyResampled`). */
export async function assertHostMemoryResampled(op: string): Promise<void> {
  const refused = refusalOf(await admitHeavyResampled(op));
  if (refused) throw refused;
}

/** `status` with the localized note when its work waits for memory (the indexer's queue, or the L3 pass); unchanged otherwise. */
export function withDeferralNote(status: IndexLevelStatus): IndexLevelStatus {
  if (status.l3Waiting === "memory") return { ...status, note: memoryDeferralNote("l3") };
  if (status.deferred === "memory") return { ...status, note: memoryDeferralNote("indexer") };
  return status;
}

/**
 * What the index status says while background work waits for memory (`IndexLevelStatus.note`): the indexer's queued files, or the
 * L3 pass a person asked for. Both keep asking, so the note clears itself when the host has the heap again.
 */
export function memoryDeferralNote(kind: "indexer" | "l3"): string {
  return kind === "l3"
    ? vscode.l10n.t("Code analysis is waiting: the editor is low on memory. It starts by itself when memory frees up; reloading the window frees it now.")
    : vscode.l10n.t("Indexing is paused: the editor is low on memory. It continues by itself when memory frees up; reloading the window frees it now.");
}
