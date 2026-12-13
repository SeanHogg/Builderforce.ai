/** The plan-walk sentinel of a root, kept in its folder knowledge's meta (`planGuard.ts` decides what it means). */

import { folderKnowledge } from "./folderKnowledge";
import type { PlanSentinelStore } from "./planGuard";

const KEY = "plan-inflight:v1";

export function planSentinelOf(folderPath: string): PlanSentinelStore {
  const { persistence } = folderKnowledge(folderPath);
  return {
    get: () => persistence.getMeta(KEY) || undefined,
    set: (value) => persistence.setMeta(KEY, value),
  };
}
