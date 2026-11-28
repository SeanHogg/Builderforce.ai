import { createHash } from "node:crypto";
import type { EvermindRecallResult } from "@seanhogg/builderforce-brain-embedded";
import { hostLog } from "../host/hostLog";
import type { ProjectDataSnapshots } from "../localFirst/projectDataSnapshots";

const NAME = "evermind-recall";
const MAX_RECALLS = 32;

type RecallEntry = { queryHash: string; result: EvermindRecallResult };
type RecallScope = { key: string; store: ProjectDataSnapshots };

function recallKey(chatId: number | null | undefined, query: string): string {
  return createHash("sha256").update(JSON.stringify([chatId ?? null, query])).digest("hex");
}

export async function readProjectRecall(scope: RecallScope, chatId: number | null | undefined, query: string): Promise<EvermindRecallResult | null> {
  const hash = recallKey(chatId, query);
  try {
    const entries = await scope.store.read<RecallEntry[]>(scope.key, NAME);
    const cached = entries?.find((entry) => entry.queryHash === hash)?.result;
    return cached ? { ...cached, mode: "offline-frozen" } : null;
  } catch {
    hostLog("[project memory] Could not read the recall snapshot.");
    return null;
  }
}

/** Refresh the exact query slot, including clearing it when the server no longer supplies a match. */
export async function writeProjectRecall(scope: RecallScope, chatId: number | null | undefined, query: string, result: EvermindRecallResult | null): Promise<void> {
  const hash = recallKey(chatId, query);
  try {
    await scope.store.update<RecallEntry[]>(scope.key, NAME, (entries = []) => {
      const kept = entries.filter((entry) => entry.queryHash !== hash);
      if (result?.seeded && result.items.length) kept.push({ queryHash: hash, result });
      else if (kept.length === entries.length) return entries;
      return kept.slice(-MAX_RECALLS);
    });
  } catch {
    hostLog("[project memory] Could not update the recall snapshot.");
  }
}
