/**
 * The ONE `maxSpawnDepth` rule for the on-prem session path.
 *
 * Shared admission (`canSpawnChild` in @builderforce/agent-run) is root-only: only a depth-0 run can
 * create children. Config `agents.defaults.subagents.maxSpawnDepth` can therefore only DISABLE spawning
 * (< 1); a value above 1 cannot make a depth-1 child a spawner. Every site that asks "may this caller
 * spawn?" or "what is the max depth?" — spawnSubagentDirect, the subagents tool, the sub-agent tool
 * deny-lists, the child prompt — reads it here, so they cannot disagree.
 */

import { canSpawnChild } from "@builderforce/agent-run";
import type { BuilderForceAgentsConfig } from "../config/config.js";

/** Depth of a direct child of a root run: the deepest lineage shared admission allows. */
export const MAX_EFFECTIVE_SPAWN_DEPTH = 1;

/** Configured maxSpawnDepth clamped to what shared admission can honour (0 = spawning disabled). */
export function effectiveMaxSpawnDepth(cfg?: BuilderForceAgentsConfig): number {
  const configured = cfg?.agents?.defaults?.subagents?.maxSpawnDepth ?? MAX_EFFECTIVE_SPAWN_DEPTH;
  return Math.min(configured, MAX_EFFECTIVE_SPAWN_DEPTH);
}

/** May a caller at `callerDepth` spawn children under this config? */
export function canSpawnAtDepth(cfg: BuilderForceAgentsConfig | undefined, callerDepth: number): boolean {
  return canSpawnChild(callerDepth) && effectiveMaxSpawnDepth(cfg) >= 1;
}

/** How a child at `childDepth` addresses its owner (wording shared by the spawn request and the prompt). */
export function subagentOwnerLabel(childDepth: number): string {
  return childDepth >= 2 ? "the parent orchestrator" : "the main agent";
}
