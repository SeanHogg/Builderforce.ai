/**
 * A durable run's place in a delegation tree — the ONE field the cloud engine reads.
 *
 * Every durable run is an OWNER: it may spawn background children (`orchestrate.live`)
 * through the one cloud backing (`cloudLiveOrchestration.ts`). A run that is itself a
 * sub-agent additionally carries its `spec`: it is a clone of its owner (the owner's
 * capabilities, minus only what a child mechanically cannot do — `cloudSubagent.ts`),
 * with tokens billed to the run at the root of its tree and no finalize of its own (the
 * root opens the pull request for the whole tree). A run with no delegation — a rehearsal —
 * holds no delegation capabilities at all: a dry run must not start real runs.
 */

import type { OwnerRunCatalog } from '@builderforce/agent-run';
import { childCapabilities, DELEGATION_CAPABILITIES, type Capability, type PolicyGate, type ToolSchema } from '@builderforce/agent-tools';
import type { CloudChildSpec } from './cloudChildRuns';
import type { LiveParentRun } from './cloudLiveOrchestration';
import type { RuntimeService } from './RuntimeService';

export interface CloudRunDelegation {
  /** This run, as the owner its children inherit from. */
  parent: LiveParentRun;
  runtime: RuntimeService;
  /** Present when this run is itself someone's sub-agent. */
  spec?: CloudChildSpec;
}

/** The capability set a run holds, given its place in the tree. */
export function delegationCaps(base: ReadonlySet<Capability>, delegation: CloudRunDelegation | undefined): ReadonlySet<Capability> {
  if (!delegation) return new Set([...base].filter((c) => !DELEGATION_CAPABILITIES.includes(c)));
  const spec = delegation.spec;
  return spec ? childCapabilities(base) : base;
}

/** The run a tree's tokens bill to — its root, so a fan-out is one run against the cap. */
export const meterExecutionIdOf = (executionId: number, delegation: CloudRunDelegation | undefined): number =>
  delegation?.spec?.rootExecutionId ?? executionId;

/** Whether this run is a sub-agent (it never finalizes; its root does). */
export const isChildDelegation = (delegation: CloudRunDelegation | undefined): boolean => !!delegation?.spec;

/**
 * The catalog the owner-run standards decision reads (`ownerRunSystemPrompt`): the run's tools under the gates its policy binds
 * (`policyOf` reads the same `policyGates`). A sub-agent has none: its block was decided by role in `prepareChildStart`.
 */
export function ownerCatalogOf(
  tools: readonly ToolSchema[],
  opts: { delegation?: CloudRunDelegation; policyGates?: readonly PolicyGate[] },
): OwnerRunCatalog | undefined {
  if (isChildDelegation(opts.delegation)) return undefined;
  return { toolNames: tools.map((t) => t.function.name), ...(opts.policyGates ? { gates: opts.policyGates } : {}) };
}
