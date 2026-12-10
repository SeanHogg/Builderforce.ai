/**
 * Renderers for the report's STATE blocks: the policy fold, the sign-off gate, the per-pass
 * limits and the pass table. Each returns the block's body lines.
 */
import { capText, line } from '@builderforce/diagnostics-report';
import type {
  ManagerConfig,
  ManagerOverview,
  ManagerPassRecord,
  ManagerPolicy,
  ManagerRunTask,
} from '../builderforceApi';
import { formatAge } from '../duration';
import { ageMs, effective, tri, workspaceTierValue } from './format';
import { COUNTER_NAMES, classifyPass, passCountersFrom } from './model';
import type { PassLimits, SignoffRollup } from './summaries';

/** Manager identity + the effective/stored/inherited fold, tier by tier. */
const POLICY_KEYS: ReadonlyArray<keyof ManagerPolicy & keyof ManagerConfig> = [
  'enabled', 'autoBusinessValue', 'autoPrioritize', 'autoAssign', 'autoSchedule',
  'requireSignoffToComplete', 'allowAutoMerge', 'prMergePolicy',
  'allowUnattendedCeremonies', 'allowAgentReassignment',
  'agentReassignIdleHours', 'agentReassignMaxPerSession',
  // 0386. Decisive when reading a `lane_unconfigured` cohort: with the grant withheld the
  // manager is REPORTING a gap it is deliberately not closing, which is a policy answer
  // rather than a defect — and the two are indistinguishable without this row.
  'allowAutoStaffLanes',
  // Decisive on a "filed twelve tickets, staffed nobody" capture: with this ON, every
  // coordination call a non-manager makes is refused `403 manager role required`, and the
  // run looks like an agent that would not staff its work rather than one that could not.
  'coordinationRequiresManager',
];

export function formatPolicy(
  policy: ManagerPolicy,
  config: ManagerConfig | null,
  tenantPolicy: ManagerPolicy,
  tenantConfig: ManagerOverview['tenantConfig'],
): string[] {
  return POLICY_KEYS.map((key) => line(
    key,
    // Effective first (what the manager may actually do), then the two tiers that
    // produced it — the whole point is to see WHICH tier turned something off.
    `${effective(policy[key])}   [project: ${config ? tri(config[key]) : 'no row'} · workspace: ${
      tri(workspaceTierValue(tenantConfig, tenantPolicy, key))
    }]`,
  ));
}

/**
 * The sign-off gate: what it is waiting on, and — the part that decides whether a human
 * or the manager has to act — WHO owes each outstanding slot.
 */
export function formatSignoffs(rollup: SignoffRollup, actionCount: number): string[] {
  if (rollup.heldTickets === 0) {
    return [`(the gate held no ticket in the last ${actionCount} decisions)`];
  }
  const out: string[] = [];
  out.push(line('tickets held by the gate', rollup.heldTickets));
  out.push(line('of those, a role was actually asked to sign off', rollup.askedTickets));
  out.push(line('required slots counted', rollup.requiredTotal));
  out.push(line('satisfied', `${rollup.satisfiedTotal}${rollup.requiredTotal > 0 ? ` of ${rollup.requiredTotal}` : ''}`));
  out.push('');
  if (!rollup.hasOwnership) {
    out.push('slot ownership: NOT REPORTED by these decisions (they predate the manager');
    out.push('  journalling who owes each slot). The zeros below are "unknown", not "none" —');
    out.push('  open the ticket\'s Sign-off & Accountability tab for the per-slot truth.');
    return out;
  }
  out.push('who owes the outstanding slots:');
  out.push(line('  agent-owed (the manager can ask)', rollup.dispatchable));
  out.push(line('  owed by a person', rollup.humanOwed));
  out.push(line('  NOBODY assigned', rollup.unstaffed));
  if (rollup.attestationExhausted > 0) {
    // Agent-owed, but no longer counted in the askable number above — say so, or the
    // agent-owed line reads as though these slots were satisfied.
    out.push(line('  agent-owed but NEVER ANSWERS (asking stopped)', rollup.attestationExhausted));
  }
  if (rollup.unassignedRoles.length) {
    out.push('');
    out.push('roles outstanding with no assignee (this is what "nobody is assigned" means');
    out.push('on a ticket the manager says is awaiting sign-off):');
    for (const r of rollup.unassignedRoles) out.push(`  ${r.role}: ${r.count}`);
  }
  if (rollup.waitingOnPeople.length) {
    out.push('');
    out.push('waiting on a person:');
    for (const p of rollup.waitingOnPeople) out.push(`  ${p.who}: ${p.count}`);
  }
  return out;
}

/** The per-pass ceilings and dispatch ownership, as the passes themselves reported. */
export function formatLimits(limits: PassLimits): string[] {
  const out: string[] = [];
  const show = (label: string, v: number | boolean | null) =>
    out.push(line(label, v == null ? '(not reported by these decisions)' : String(v)));
  show('ownsDispatch (this pass starts runnable work itself)', limits.ownsDispatch);
  show('triage dispatch cap (billable runs per pass)', limits.triageDispatchCap);
  show('coverage remediation cap (flagged tickets per pass)', limits.remediationCap);
  out.push('');
  show('stalled tickets seen last triage', limits.stalledSeen);
  show('unstuck last triage', limits.unstuck);
  show('deferred to the next pass (triage)', limits.deferred);
  show('deferred to the next pass (coverage)', limits.remediationDeferred);
  return out;
}

/** The pass table: every management pass, what happened to it, and its counters. */
export function formatPasses(
  runTasks: readonly ManagerRunTask[],
  nowMs: number | null,
  passRecords: ReadonlyMap<number, ManagerPassRecord>,
): string[] {
  if (runTasks.length === 0) return ['(no management pass cards exist for this project)'];
  const out: string[] = [];
  for (const [i, t] of runTasks.entries()) {
    const outcome = classifyPass(t, nowMs);
    const created = ageMs(t.createdAt, nowMs);
    const took = t.completedAt && Number.isFinite(Date.parse(t.completedAt)) && Number.isFinite(Date.parse(t.createdAt))
      ? formatAge(Date.parse(t.completedAt) - Date.parse(t.createdAt))
      : null;
    out.push(
      `${String(i + 1).padStart(2, ' ')}. ${t.key}  outcome=${outcome}  status=${t.status}`
      + `  created=${t.createdAt}${created == null ? '' : ` (${formatAge(created)} ago)`}`
      + `  completed=${t.completedAt ?? '—'}${took ? ` (took ${took})` : ''}`,
    );
    const counters = passCountersFrom(passRecords.get(t.id));
    if (counters) {
      out.push(`     counters: ${COUNTER_NAMES.filter((n) => counters[n] != null).map((n) => `${n}=${counters[n]}`).join(' ')}${counters.flagged != null ? ` flagged=${counters.flagged}` : ''}`);
    }
    if (t.summary) out.push(`     summary: ${capText(t.summary)}`);
  }
  return out;
}
