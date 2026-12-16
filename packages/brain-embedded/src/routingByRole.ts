/**
 * Which model served each ROLE, and how the run moved from analysis to code.
 *
 * The per-model scorecard says what each model did; it cannot say that every `code`
 * turn was answered by the model that planned, or that analysis never ended. Chat #6
 * read as "MiniMax: 899 turns" while the real story was 778 `plan` turns, 262 `code`
 * turns on the same Flash model, 198 analysis→code re-asks that changed nothing and
 * zero `hand_off` calls. These lines tell that story from the recorded trace.
 *
 * Pure over the trace, like `modelScorecard.ts`, so every copy surface renders the same.
 */
import type { BrainTraceEvent } from './brainTriage';
import type { ModelTurn } from './modelScorecard';
import { FAILOVER_SEPARATOR } from './runStore/gatewayRoutingTrace';
import { PROGRESS_FORCED_LABEL } from './runStore/progressFinishFacts';
import { HAND_OFF_CLASH_LABEL, HAND_OFF_MODE_LABEL, describeClash, type HandOffDecision } from './handOffParallelism';

export interface RoleRouting {
  role: string;
  turns: number;
  /** Turns per model that served this role, most first. */
  models: Array<{ model: string; turns: number }>;
  /** Gateway failovers seen on this role's turns, most first (`model:status kind`). */
  failovers: Array<{ failover: string; turns: number }>;
}

export interface RoutingByRole {
  roles: RoleRouting[];
  /** Analysis → code re-asks (`llm.role_handoff`). */
  coderReasks: number;
  /** Explicit `hand_off` calls the planner made. */
  handOffs: number;
  /** Times a rule forced the hand-off turn: the analysis budget (`loop.hand_off_due`) or A3's escalation
   *  (`loop.progress_forced` with `forced: 'hand_off'`, e.g. the read-only streak). */
  handOffsForced: number;
  /** Of {@link handOffsForced}, the ones A3's progress guard forced. */
  handOffsForcedByProgress?: number;
  /** The progress signals behind those (e.g. `read_only_streak`), distinct, in trace order. */
  handOffsForcedSignals?: string[];
  /** Times analysis ended without a hand-off once the budget was spent. */
  planBudgetsSpent: number;
  /** How each hand-off ran (`hand_off.mode`): side by side, inline or mixed, and the overlap that decided it. */
  handOffModes?: HandOffDecision[];
  /** Plans sent back once because their tasks' paths overlapped (`hand_off.scope_clash`). */
  handOffClashesRefused?: number;
}

function decisionOf(e: BrainTraceEvent): HandOffDecision | null {
  const a = e.args as Partial<HandOffDecision> | undefined;
  if (!a || (a.mode !== 'parallel' && a.mode !== 'inline' && a.mode !== 'mixed')) return null;
  return {
    mode: a.mode,
    parallelTasks: Array.isArray(a.parallelTasks) ? a.parallelTasks : [],
    inlineTasks: Array.isArray(a.inlineTasks) ? a.inlineTasks : [],
    clash: a.clash ?? null,
  };
}

/** One hand-off's line: how it ran and, where tasks went inline over an overlap, which. */
function decisionLine(d: HandOffDecision): string {
  const counts = d.mode === 'parallel' ? `${d.parallelTasks.length} side by side`
    : d.mode === 'mixed' ? `${d.parallelTasks.length} side by side, ${d.inlineTasks.length} inline`
    : `${d.inlineTasks.length} inline`;
  return `  • hand_off: ${d.mode} — ${counts}${d.clash && d.mode !== 'parallel' ? ` · overlap: ${describeClash(d.clash)}` : ''}`;
}

const ranked = (counts: Map<string, number>): Array<[string, number]> =>
  [...counts.entries()].sort((a, b) => b[1] - a[1]);

export function routingByRole(turns: readonly ModelTurn[], events: readonly BrainTraceEvent[]): RoutingByRole {
  const byRole = new Map<string, { turns: number; models: Map<string, number>; failovers: Map<string, number> }>();
  for (const t of turns) {
    if (t.failed || !t.role) continue;
    const entry = byRole.get(t.role) ?? { turns: 0, models: new Map(), failovers: new Map() };
    entry.turns += 1;
    entry.models.set(t.model, (entry.models.get(t.model) ?? 0) + 1);
    for (const f of t.failovers?.split(FAILOVER_SEPARATOR) ?? []) if (f) entry.failovers.set(f, (entry.failovers.get(f) ?? 0) + 1);
    byRole.set(t.role, entry);
  }
  const count = (label: string): number => events.filter((e) => e.label === label).length;
  // One label, two events (`runPolicyTraces.ts`): the implicit re-ask names the planner it
  // left (`from`), the explicit `hand_off` names the tool it came through (`via`).
  const roleHandoffs = events.filter((e) => e.label === 'llm.role_handoff');
  const hasArg = (e: BrainTraceEvent, key: string): boolean => !!e.args && typeof e.args === 'object' && key in (e.args as Record<string, unknown>);
  // A3's escalation forces the same single-tool hand_off turn the budget does (`@builderforce/agent-run` `policy/guards/forced`).
  const progressForced = events
    .filter((e) => e.label === PROGRESS_FORCED_LABEL && !!e.args && typeof e.args === 'object')
    .map((e) => e.args as Record<string, unknown>)
    .filter((a) => a.forced === 'hand_off');
  const progressForcedHandOffs = progressForced.length;
  const progressSignals = [...new Set(progressForced.map((a) => (typeof a.signal === 'string' ? a.signal : '')).filter(Boolean))];
  return {
    roles: [...byRole.entries()].map(([role, e]) => ({
      role,
      turns: e.turns,
      models: ranked(e.models).map(([model, n]) => ({ model, turns: n })),
      failovers: ranked(e.failovers).map(([failover, n]) => ({ failover, turns: n })),
    })),
    coderReasks: roleHandoffs.filter((e) => hasArg(e, 'from')).length,
    handOffs: roleHandoffs.filter((e) => hasArg(e, 'via')).length,
    handOffsForced: count('loop.hand_off_due') + progressForcedHandOffs,
    handOffsForcedByProgress: progressForcedHandOffs,
    handOffsForcedSignals: progressSignals,
    planBudgetsSpent: count('loop.plan_budget_spent'),
    handOffModes: events.filter((e) => e.label === HAND_OFF_MODE_LABEL).map(decisionOf).filter((d): d is HandOffDecision => d !== null),
    handOffClashesRefused: count(HAND_OFF_CLASH_LABEL),
  };
}

/** ` · N forced by <cause>` — the analysis budget, the progress guard, or both ('' when nothing forced a hand-off). */
function forcedText(r: RoutingByRole): string {
  const byProgress = r.handOffsForcedByProgress ?? 0;
  const byBudget = r.handOffsForced - byProgress;
  const causes = [byBudget > 0 ? 'the analysis budget' : '', byProgress > 0 ? `the progress guard${r.handOffsForcedSignals?.length ? ` (${r.handOffsForcedSignals.join(', ')})` : ''}` : ''].filter(Boolean);
  return r.handOffsForced ? ` · ${r.handOffsForced} forced by ${causes.join(' and ')}` : '';
}

/** `Routing by role:` lines — nothing when no turn recorded its role. */
export function formatRoutingByRole(r: RoutingByRole | undefined): string[] {
  if (!r || r.roles.length === 0) return [];
  const lines = ['Routing by role:'];
  for (const role of r.roles) {
    const models = role.models.slice(0, 3).map((m) => `${m.model} ×${m.turns}`).join(', ');
    const left = role.failovers.length
      ? ` · gateway left: ${role.failovers.slice(0, 4).map((f) => `${f.failover} ×${f.turns}`).join(', ')}`
      : '';
    lines.push(`  • ${role.role}: ${role.turns} turn(s) — ${models}${left}`);
  }
  lines.push(
    `  • analysis → code: ${r.coderReasks} re-ask(s) on a first edit · ${r.handOffs} hand_off call(s)`
      + forcedText(r)
      + (r.planBudgetsSpent ? ` · ${r.planBudgetsSpent} ended analysis with no hand-off` : '')
      + (r.handOffClashesRefused ? ` · ${r.handOffClashesRefused} plan(s) sent back once for overlapping paths` : ''),
  );
  for (const d of r.handOffModes ?? []) lines.push(decisionLine(d));
  // The failure this section exists for: the planner re-asked a stronger coder and the
  // same model answered. Only an unpinned run re-asks, so a pin never raises it.
  const plan = r.roles.find((x) => x.role === 'plan')?.models[0]?.model;
  const code = r.roles.find((x) => x.role === 'code');
  if (r.coderReasks > 0 && plan && code && code.models.length === 1 && code.models[0]!.model === plan) {
    lines.push(`  ⚠ every code turn was answered by the planning model (${plan}) — no stronger connected coder served one. See "gateway left" above, or the connected accounts' health in the / menu.`);
  }
  return lines;
}
