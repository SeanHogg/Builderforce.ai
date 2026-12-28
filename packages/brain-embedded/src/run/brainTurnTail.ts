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

import type { BrainTraceEvent } from '../brainTraceEvent';
import { resultObject } from '@builderforce/run-guards';
import type { TurnMenu } from '@builderforce/agent-run';
import { WORKSPACE_INSPECTION_TOOLS } from '@builderforce/agent-tools';
import type { BrainRunContext } from '../runStore/brainRunContext';
import { runTrace } from '../runStore/runCells';
import { computeProgressLine } from './progressLine';
import { readLedgerSection } from './readLedgerSection';

/** Share one current-run snapshot across the read ledger, progress line and planning brief. */
function turnTrace(run: BrainRunContext, tools: number): BrainTraceEvent[] {
  return tools > 0 ? runTrace(run.c) : [];
}

/** The run's record for a turn that offers `tools` of them: nothing for a turn that offers none. The files already in context
 *  (`readLedgerSection.ts`) ride every tool turn once a file is read — not held to `brief()`'s observation threshold — so the
 *  turn after a steer still says which files are above it, unchanged. */
export function runBrief(run: BrainRunContext, tools: number, trace = turnTrace(run, tools)): string {
  const brief = tools > 0 ? run.knowledge.brief() ?? '' : '';
  const reads = tools > 0 ? readLedgerSection(trace) : '';
  const progress = tools > 0 ? computeProgressLine(trace) : '';
  return [brief, reads, progress].map((section) => section.trim()).filter(Boolean).join('\n\n');
}

const PLAN_INSPECTION_TOOLS = new Set<string>([...WORKSPACE_INSPECTION_TOOLS, 'semantic_search', 'repo_map', 'code_dossier']);

/** Keep the plan grounded without making repeated discovery the default for a sparse workspace. */
function planningBrief(trace: readonly BrainTraceEvent[]): string {
  // A pin records attempts too. Only a successful read supplies evidence for the plan.
  let attempted = false;
  for (const event of trace) {
    if (event.category !== 'tool' || !PLAN_INSPECTION_TOOLS.has(event.label)) continue;
    attempted = true;
    if (event.isError || event.truncated || event.result == null) continue;
    const result = resultObject(event.result);
    if (result?.truncated || result?.ok === false) continue;
    return 'Use the returned evidence to give the plan now, including verification. A complete listing with no implementation is enough. Propose locations as assumptions instead of searching for more names. Only follow up on a material gap. Failed or truncated results do not establish absence.';
  }
  return attempted
    ? 'Incomplete inspection. Narrow only the missing evidence or explain the limitation. Do not repeat the same calls or infer absence.'
    : 'Read-only planning. Gather evidence in one batch. Read supplied paths directly. Otherwise combine one root listing with one focused search for existing behavior and any known documentation reads. Avoid speculative searches for proposed names. Then give the plan with verification steps.';
}

/** The turn's menu with the run's record at the head of its tail (nothing added to a turn that offers no tools). */
export function withRunBrief(run: BrainRunContext, menu: TurnMenu | void, planning = false): TurnMenu | void {
  const count = (menu?.tools ?? run.allTools ?? []).length;
  const trace = turnTrace(run, count);
  const ledger = runBrief(run, count, trace);
  const plan = planning && count > 0 ? planningBrief(trace) : '';
  const sections = [ledger, plan, ...(menu?.tail ?? [])].map((section) => (section ?? '').trim()).filter(Boolean);
  if (sections.length === 0) return menu;
  return { ...(menu ?? {}), tail: [sections.join('\n\n')] };
}
