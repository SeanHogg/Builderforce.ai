/**
 * The ONE host heap line of Copy diagnostics (the `loadTrace` answer's `heap`): used and limit, the session's five largest heap
 * costs (`heapCost.ts`) and the newest heap snapshot (`heapSnapshots.ts`). English on purpose, like the rest of the diagnostics:
 * a triager reads it, not the person.
 */

import { getHeapStatistics } from "node:v8";
import { heapCostLine, largestHeapCosts, type HeapCost } from "./heapCost";
import { newestSnapshot, snapshotFolders } from "./heapSnapshots";
import { recentStallsLine } from "./stallHistory";

const mb = (bytes: number): string => `${(bytes / 1048576).toFixed(1)}MB`;

export interface HostHeapLineDeps {
  stats?: () => { used_heap_size: number; heap_size_limit: number };
  largest?: () => readonly HeapCost[];
  newest?: (folders: readonly string[]) => Promise<string | undefined>;
  /** The recent host stalls with their top functions (`stallHistory.ts`); "" when none. */
  stalls?: () => string;
}

/** `heap used=812.3MB limit=4396.0MB · largest: review.run heapUsed=… delta=+… lagMax=…ms; … · snapshot=<path|none>[ · N recent host stalls: …]` */
export async function hostHeapLine(storageDir: string, deps: HostHeapLineDeps = {}): Promise<string> {
  const stats = (deps.stats ?? getHeapStatistics)();
  const largest = (deps.largest ?? largestHeapCosts)();
  const snapshot = await (deps.newest ?? newestSnapshot)(snapshotFolders(storageDir)).catch(() => undefined);
  const costs = largest.length > 0 ? largest.map(heapCostLine).join("; ") : "none yet";
  const stalls = (deps.stalls ?? recentStallsLine)();
  return `heap used=${mb(stats.used_heap_size)} limit=${mb(stats.heap_size_limit)} · largest: ${costs} · snapshot=${snapshot ?? "none"}${stalls ? ` · ${stalls}` : ""}`;
}
