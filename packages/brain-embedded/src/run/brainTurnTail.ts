/**
 * What the run has already established, in front of THIS turn only (PRD 35 Â§4 WS4, parity ruling T6). The Brain restates its
 * own record of what it read and changed (`run.knowledge.brief()`) before every turn that can call tools, so the model reasons
 * from it instead of re-deriving the codebase (its reasoning is stripped from the transcript, and old tool results compact away).
 * The record and a forced turn's brief ride the request in ONE section of the volatile tail, LAST: the cache breakpoint lands
 * before it, and the packer keeps it last without mistaking it for the person's request.
 *
 * The agent joins a turn's tail sections with a line break; the Brain joins them with a blank line. One joined section
 * is how the request carries the Brain's own wording.
 */

import type { BrainTraceEvent } from '../brainTraceEvent';
import { resultObject } from '@builderforce/agent-tools/run-guards';
import { hasNoCodeDeliverable, type TurnMenu } from '@builderforce/agent-run';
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
 *  (`readLedgerSection.ts`) ride every tool turn once a file is read â€” not held to `brief()`'s observation threshold â€” so the
 *  turn after a steer still says which files are above it, unchanged. */
export function runBrief(run: BrainRunContext, tools: number, trace = turnTrace(run, tools)): string {
  const brief = tools > 0 ? run.knowledge.brief() ?? '' : '';
  const reads = tools > 0 ? readLedgerSection(trace) : '';
  const progress = tools > 0 ? computeProgressLine(trace) : '';
  return [brief, reads, progress].map((section) => section.trim()).filter(Boolean).join('\n\n');
}

const PLAN_INSPECTION_TOOLS = new Set<string>([...WORKSPACE_INSPECTION_TOOLS, 'semantic_search', 'repo_map', 'code_dossier']);

/** Keep the plan grounded without making repeated discovery the default for a sparse workspace. */
type Evidence = 'new' | 'incomplete' | 'grounded' | 'exhausted';

function planningBrief(evidence: Evidence): string {
  if (evidence === 'grounded' || evidence === 'exhausted') {
    return 'Use the returned evidence to give the plan now, including verification. A complete listing with no implementation is enough. Propose locations as assumptions instead of searching for more names. Only follow up on a material gap. Failed or truncated results do not establish absence.';
  }
  return evidence === 'incomplete'
    ? 'Incomplete inspection. Narrow only the missing evidence or explain the limitation. Do not repeat the same calls or infer absence.'
    : 'Read-only planning. Gather evidence in one batch. Read supplied paths directly. Otherwise combine one root listing with one focused search for existing behavior and any known documentation reads. Avoid speculative searches for proposed names. Then give the plan with verification steps.';
}

export function namedPlanTools(run: BrainRunContext): Set<string> {
  return new Set([...run.promptTools.turn, ...run.promptTools.contract,
    ...(run.promptTools.obligation ?? []), ...(run.userRequest.match(/[\w-]+/g) ?? [])]);
}

function documentationOnly(paths: unknown): boolean {
  if (!Array.isArray(paths)) return false;
  const names = paths.map(path => typeof path === 'string' ? path.split(/[\\/]/).pop() ?? '' : '');
  return names.every(name => name.trim()) && hasNoCodeDeliverable(names);
}

function unfilteredRoot(event: BrainTraceEvent): boolean {
  const args = resultObject(event.args);
  return !!args && !args.glob && (args.path === undefined || args.path === '.' || args.path === '');
}

/** A search miss alone says nothing about the repository. Require an unfiltered inventory too. */
function discoveryResult(event: BrainTraceEvent, result: Record<string, unknown> | null) {
  if (result?.ok !== true) return 'open';
  if (event.label === 'read_file') return 'read';
  if (result.truncated !== false || !unfilteredRoot(event)) return 'open';
  if (event.label === 'list_files' && documentationOnly(result.paths)) return 'inventory';
  if (event.label === 'search_code' && result.total === 0 && Array.isArray(result.matches) && !result.matches.length) return 'miss';
  return 'open';
}

function incomplete(event: BrainTraceEvent, result: Record<string, unknown> | null): boolean {
  return !!event.isError || !!event.truncated || event.result == null || !!result?.truncated || result?.ok === false;
}

/** Resolve the brief and menu from the same trace. Any unresolved inspection keeps discovery open. */
function planningEvidence(trace: readonly BrainTraceEvent[]): Evidence {
  let evidence: Evidence = 'new';
  const observations = new Set<ReturnType<typeof discoveryResult>>();
  for (const event of trace) {
    if (event.label === 'steer.applied') observations.add('open');
    if (event.category !== 'tool') continue;
    if (!PLAN_INSPECTION_TOOLS.has(event.label)) {
      observations.add('open');
      continue;
    }
    const result = resultObject(event.result);
    if (incomplete(event, result)) {
      observations.add('open');
      if (evidence === 'new') evidence = 'incomplete';
      continue;
    }
    evidence = 'grounded';
    observations.add(discoveryResult(event, result));
  }
  return !observations.has('open') && observations.has('inventory') && observations.has('miss') ? 'exhausted' : evidence;
}

/** Drop speculative discovery from the advertised menu only. Preserve explicitly requested tools,
 * contracts, direct reads, clarification, and router access. Never force a final answer. */
function planMenu(run: BrainRunContext, menu: TurnMenu): TurnMenu {
  if (!menu.tools || menu.toolChoice || menu.final) return menu;
  const named = namedPlanTools(run);
  const tools = menu.tools.filter(({ function: { name } }) =>
    (name !== 'list_files' && name !== 'search_code') || named.has(name));
  return tools.length ? { ...menu, tools } : menu;
}

/** The turn's menu with the run's record at the head of its tail (nothing added to a turn that offers no tools). */
export function withRunBrief(run: BrainRunContext, menu: TurnMenu | void, planning = false): TurnMenu | void {
  const count = (menu?.tools ?? run.allTools ?? []).length;
  const trace = turnTrace(run, count);
  const evidence = planning && count > 0 ? planningEvidence(trace) : undefined;
  if (evidence === 'exhausted' && menu) menu = planMenu(run, menu);
  const ledger = runBrief(run, count, trace);
  const plan = evidence ? planningBrief(evidence) : '';
  const sections = [ledger, plan, ...(menu?.tail ?? [])].map((section) => (section ?? '').trim()).filter(Boolean);
  if (sections.length === 0) return menu;
  return { ...(menu ?? {}), tail: [sections.join('\n\n')] };
}
