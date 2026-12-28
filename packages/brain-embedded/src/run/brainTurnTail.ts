/**
 * What the run has already established, in front of THIS turn only (PRD 35 §4 WS4, parity ruling T6). The Brain restates its
 * own record of what it read and changed (`run.knowledge.brief()`) before every turn that can call tools, so the model reasons
 * from it instead of re-deriving the codebase (its reasoning is stripped from the transcript, and old tool results compact away).
 * The record and a forced turn's brief ride the request in ONE section of the volatile tail, LAST: the cache breakpoint lands
 * before it, and the packer keeps it last without mistaking it for the person's request.
 *
 * The agent joins a turn's tail sections with a line break; the Brain joins them with a blank line. One joined section
 * is how the request carries the Brain's own wording.
 */

import type { TurnMenu } from '@builderforce/agent-run';
import { WORKSPACE_INSPECTION_TOOLS } from '@builderforce/agent-tools';
import type { BrainRunContext } from '../runStore/brainRunContext';
import { runTrace } from '../runStore/runCells';
import { computeProgressLine } from './progressLine';
import { readLedgerSection } from './readLedgerSection';

/**
 * The host-derived progress line (PRD 45 §4.7 B5): one deterministic line from the
 * run's OWN trace — files changed so far, how many are checked, and what the push
 * gate still needs. A pure function of the recorded trace, so it needs zero model
 * cooperation. Nothing for a turn that offers no tools (or no recorded changes).
 */
export function progressLine(run: BrainRunContext, tools: number): string {
  if (tools <= 0) return '';
  return computeProgressLine(runTrace(run.c));
}

/** The run's record for a turn that offers `tools` of them: nothing for a turn that offers none. The files already in context
 *  (`readLedgerSection.ts`) ride every tool turn once a file is read — not held to `brief()`'s observation threshold — so the
 *  turn after a steer still says which files are above it, unchanged. */
export function runBrief(run: BrainRunContext, tools: number): string {
  const brief = tools > 0 ? run.knowledge.brief() ?? '' : '';
  const reads = tools > 0 ? readLedgerSection(runTrace(run.c)) : '';
  const progress = progressLine(run, tools);
  return [brief, reads, progress].map((section) => section.trim()).filter(Boolean).join('\n\n');
}

export const PLAN_INSPECTION_TOOLS = [...WORKSPACE_INSPECTION_TOOLS, 'semantic_search', 'repo_map', 'code_dossier'] as const;

/** Keep the plan grounded without making repeated discovery the default for a sparse workspace. */
function planningBrief(used: ReadonlySet<string>): string {
  const inspected = PLAN_INSPECTION_TOOLS.some(name => used.has(name));
  return inspected
    ? 'Give the requested plan now using the returned evidence. If the implementation is missing, describe proposed locations as assumptions. Do not repeat listings or searches. Only inspect further for a specific unresolved dependency that would change the plan. Failed or truncated results do not establish absence.'
    : 'Read-only planning. Gather evidence in one batch. Use supplied paths directly. For an unfamiliar workspace combine one root listing, relevant entry-point searches and independent documentation reads in that batch. Then give a concise plan with verification steps. Do not implement it.';
}

/** The turn's menu with the run's record at the head of its tail (nothing added to a turn that offers no tools). */
export function withRunBrief(run: BrainRunContext, menu: TurnMenu | void, planning = false): TurnMenu | void {
  const count = (menu?.tools ?? run.allTools ?? []).length;
  const ledger = runBrief(run, count);
  const plan = planning && count > 0 ? planningBrief(run.usedTools) : '';
  const sections = [ledger, plan, ...(menu?.tail ?? [])].map((section) => (section ?? '').trim()).filter(Boolean);
  if (sections.length === 0) return menu;
  return { ...(menu ?? {}), tail: [sections.join('\n\n')] };
}
