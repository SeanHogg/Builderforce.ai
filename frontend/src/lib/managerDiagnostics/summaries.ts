/**
 * Summaries the manager report derives from the decision feed: the sign-off rollup, the
 * per-pass limits, the board-staffing verdict and the repeated-decision grouping. PURE.
 */
import type { ManagerAction } from '../builderforceApi';
import type { ManagerDiagnosticsInput } from './model';

/** Tolerant parse of an action's `detail` JSON blob — never throws, never guesses. */
export function parseActionDetail(detail: string | null | undefined): Record<string, unknown> | null {
  if (!detail) return null;
  try {
    const parsed: unknown = JSON.parse(detail);
    return parsed && typeof parsed === 'object' && !Array.isArray(parsed)
      ? (parsed as Record<string, unknown>)
      : null;
  } catch {
    return null;
  }
}

const num = (v: unknown): number | null => (typeof v === 'number' && Number.isFinite(v) ? v : null);

/** One outstanding required sign-off slot, as journalled by the manager. */
interface OutstandingSlotRow {
  roleName: string;
  state: string;
  assigneeKind: string | null;
  assigneeName: string | null;
}

/**
 * What the sign-off gate is actually waiting on, across the decisions in this window.
 *
 * This is the block whose absence made the report unable to answer the question an
 * operator asks first: the feed says "waiting on 10 of 10 required sign-offs" while the
 * ticket shows no assignee, and BOTH are true — a required participation slot is not the
 * ticket's owner. Until the report separated agent-owed slots from human-owed and
 * unstaffed ones, there was no way to tell "an agent was asked and has not answered"
 * from "nobody has ever been on this ticket".
 */
export interface SignoffRollup {
  /** Decisions in this window where the gate held a ticket. */
  heldTickets: number;
  /** Of those, how many actually dispatched a role to sign off. */
  askedTickets: number;
  requiredTotal: number;
  satisfiedTotal: number;
  /** Outstanding slots by who owes them. Counted only from rows that report ownership. */
  unstaffed: number;
  humanOwed: number;
  dispatchable: number;
  /**
   * Agent-owed slots the manager has stopped asking: the agent finished every run it was
   * given without recording a verdict, so re-asking is a proven no-op.
   *
   * Reported separately because it is SUBTRACTED from `dispatchable`. Without its own
   * line, the agent-owed count simply falls and reads as slots being satisfied — the
   * opposite of what happened.
   */
  attestationExhausted: number;
  /** Roles seen outstanding with no assignee at all, most frequent first. */
  unassignedRoles: Array<{ role: string; count: number }>;
  /** People a sign-off is waiting on, most frequent first. */
  waitingOnPeople: Array<{ who: string; count: number }>;
  /**
   * False when EVERY row predates the manager reporting slot ownership. The counts
   * above are then structurally zero and must not be read as "nothing is unstaffed".
   */
  hasOwnership: boolean;
}

export function summarizeSignoffs(actions: readonly ManagerAction[]): SignoffRollup {
  const roles = new Map<string, number>();
  const people = new Map<string, number>();
  const out: SignoffRollup = {
    heldTickets: 0, askedTickets: 0, requiredTotal: 0, satisfiedTotal: 0,
    unstaffed: 0, humanOwed: 0, dispatchable: 0, attestationExhausted: 0,
    unassignedRoles: [], waitingOnPeople: [], hasOwnership: false,
  };
  for (const a of actions) {
    const d = parseActionDetail(a.detail);
    if (!d || typeof d.signoffGate !== 'string') continue;
    out.heldTickets += 1;
    out.requiredTotal += num(d.requiredCount) ?? 0;
    out.satisfiedTotal += num(d.satisfiedCount) ?? 0;
    if (Array.isArray(d.dispatchedTo) && d.dispatchedTo.length > 0) out.askedTickets += 1;

    // Per-ticket ownership counters (newer rows). Absent on rows written before the
    // manager journalled them — tracked so the report can say which it is.
    const unstaffed = num(d.unstaffedCount);
    const humanOwed = num(d.humanOwedCount);
    const dispatchable = num(d.dispatchableCount);
    const exhausted = num(d.exhaustedCount);
    if (unstaffed != null || humanOwed != null || dispatchable != null) {
      out.hasOwnership = true;
      out.unstaffed += unstaffed ?? 0;
      out.humanOwed += humanOwed ?? 0;
      out.dispatchable += dispatchable ?? 0;
      out.attestationExhausted += exhausted ?? 0;
    }

    if (!Array.isArray(d.outstanding)) continue;
    for (const raw of d.outstanding as unknown[]) {
      if (!raw || typeof raw !== 'object') continue;
      const slot = raw as Partial<OutstandingSlotRow>;
      const role = typeof slot.roleName === 'string' ? slot.roleName : null;
      if (!role) continue;
      // `assigneeKind` present at all means this row carries ownership per slot.
      if ('assigneeKind' in slot) {
        out.hasOwnership = true;
        if (!slot.assigneeKind) roles.set(role, (roles.get(role) ?? 0) + 1);
        else if (slot.assigneeKind !== 'agent') {
          const who = `${role} → ${slot.assigneeName ?? 'unnamed'}`;
          people.set(who, (people.get(who) ?? 0) + 1);
        }
      }
    }
  }
  const rank = <T extends string>(m: Map<T, number>) =>
    [...m.entries()].sort((a, b) => b[1] - a[1]).slice(0, 8);
  out.unassignedRoles = rank(roles).map(([role, count]) => ({ role, count }));
  out.waitingOnPeople = rank(people).map(([who, count]) => ({ who, count }));
  return out;
}

/**
 * The per-pass ceilings the manager reported for itself, and whether the pass owned
 * dispatch. These are as load-bearing as the policy toggles — a capability that is ON in
 * policy still does nothing to ticket #400 if the pass stops at 10 — and none of them
 * were anywhere in this report, so "enabled: yes" read as "it will get to everything".
 *
 * Read from what the passes JOURNALLED rather than hardcoded here, so the report can
 * never claim a limit the running server does not actually use.
 */
export interface PassLimits {
  triageDispatchCap: number | null;
  remediationCap: number | null;
  /** False when the autonomous executor, not the manager, is the single dispatcher. */
  ownsDispatch: boolean | null;
  stalledSeen: number | null;
  unstuck: number | null;
  deferred: number | null;
  remediationDeferred: number | null;
}

export function summarizePassLimits(actions: readonly ManagerAction[]): PassLimits {
  const out: PassLimits = {
    triageDispatchCap: null, remediationCap: null, ownsDispatch: null,
    stalledSeen: null, unstuck: null, deferred: null, remediationDeferred: null,
  };
  // Newest-first feed: the first row carrying each field is the most recent answer.
  for (const a of actions) {
    const d = parseActionDetail(a.detail);
    if (!d) continue;
    if (a.actionType === 'triage') {
      out.triageDispatchCap ??= num(d.dispatchCap);
      out.stalledSeen ??= num(d.stalled);
      out.unstuck ??= num(d.unstuck);
      out.deferred ??= num(d.deferred);
      if (out.ownsDispatch == null && typeof d.ownsDispatch === 'boolean') out.ownsDispatch = d.ownsDispatch;
    }
    if (a.actionType === 'coordinate' && d.cap != null) {
      out.remediationCap ??= num(d.cap);
      out.remediationDeferred ??= num(d.deferred);
    }
  }
  return out;
}

/**
 * The feed the STATE summarizers read: the manager's standing verdicts, then the window.
 *
 * ── WHY EVERY STATE READER MUST GO THROUGH THIS ──────────────────────────────────
 * `summarizeBoardStaffing` and `summarizePassLimits` both work by scanning a newest-first
 * feed for the first row that carries their answer. That was correct only while those
 * decisions were re-journalled every pass. They are now written when they CHANGE (api
 * 2026.7.198) — which is the fix for the `decision_loop` finding they were tripping — and
 * one pass later the report was printing "(no board-staffing decision in the last 30 —
 * the sweep found nothing to staff)" beside 306 tickets in stages that authorise no role,
 * i.e. the exact contradiction that block exists to detect, manufactured by the report
 * itself.
 *
 * `overview.stateDecisions` asks the server for those verdicts BY NAME, at any age. They
 * are prepended (never merged into `actions`, whose length is quoted as "the last N
 * decisions") so a summarizer's first-match rule finds the standing answer, and so a
 * pre-`stateDecisions` API degrades to exactly the old window scan.
 */
export function stateAwareFeed(overview: ManagerDiagnosticsInput['overview']): ManagerAction[] {
  const standing = overview.stateDecisions;
  if (!standing) return overview.actions as ManagerAction[];
  const promote = (
    kind: 'boardStaffing' | 'triageLimits',
    actionType: ManagerAction['actionType'],
  ): ManagerAction[] => {
    const row = standing[kind];
    return row
      ? [{
        id: `state:${kind}`, taskId: null, ticketKey: null, ticketTitle: null,
        actionType, summary: row.summary, detail: row.detail, createdAt: row.createdAt,
      }]
      : [];
  };
  return [...promote('boardStaffing', 'assign'), ...promote('triageLimits', 'triage'), ...overview.actions];
}

/** One lane the board-staffing sweep found authorises nobody. */
export interface UnauthorizedLaneReport {
  laneKey: string | null;
  reason: string;
  ticketCount: number;
  /** Staffed agents that map to no role — the whole repair for `lane_agents_not_role_capable`. */
  unmappedAgents: string[];
}

/** What the board-staffing sweep itself concluded, lifted out of the decision feed. */
export interface BoardStaffingVerdict {
  at: string;
  /** The sweep's own sentence — authored by `describeLaneStaffing`, not re-derived here. */
  summary: string;
  unfilledRoleKeys: string[];
  unauthorizedLanes: UnauthorizedLaneReport[];
  filledRoleKeys: string[];
  unfillableRoleKeys: string[];
  hires: number;
  error: string | null;
}

const strings = (value: unknown): string[] =>
  (Array.isArray(value) ? value : []).filter((v): v is string => typeof v === 'string');

/**
 * The board-staffing verdict, promoted out of the appendix.
 *
 * `managed_no_role` is the largest cohort a managed board can carry, and the ONLY place
 * the platform says why is the `assign` decision this sweep journals. That decision sits
 * in the decision feed — the last prose section of the report, behind a 49-row PR pile and
 * a 60-row register — so on the measured board (project 11, 306 tickets) the answer was
 * consistently past whatever the report was pasted into, while the finding at the top
 * instructed the reader to go and find it. Reading it here is what lets the finding SAY it.
 *
 * Returns null when the sweep journalled nothing, which is itself a verdict: with a
 * standing cohort it means the sweep believes the board is fully staffed while the census
 * says nothing can dispatch — see `managed_dispatch_refused`.
 */
export function summarizeBoardStaffing(
  actions: readonly ManagerAction[],
): BoardStaffingVerdict | null {
  // Newest-first feed, and the sweep runs once per pass — so the first match is the most
  // recent pass's answer. Board-scope: it carries no ticket.
  for (const a of actions) {
    if (a.actionType !== 'assign' || a.taskId != null) continue;
    const d = parseActionDetail(a.detail);
    if (!d || (!('unauthorizedLanes' in d) && !('unfilledRoleKeys' in d))) continue;
    return {
      at: a.createdAt,
      summary: a.summary,
      unfilledRoleKeys: strings(d.unfilledRoleKeys),
      unauthorizedLanes: (Array.isArray(d.unauthorizedLanes) ? d.unauthorizedLanes : [])
        .flatMap((lane): UnauthorizedLaneReport[] => {
          if (typeof lane !== 'object' || lane == null) return [];
          const row = lane as Record<string, unknown>;
          return [{
            laneKey: typeof row.laneKey === 'string' ? row.laneKey : null,
            reason: typeof row.reason === 'string' ? row.reason : 'unknown',
            ticketCount: typeof row.ticketCount === 'number' ? row.ticketCount : 0,
            unmappedAgents: strings(row.unmappedAgents),
          }];
        }),
      filledRoleKeys: (Array.isArray(d.filled) ? d.filled : []).flatMap((f) => {
        const roleKey = typeof f === 'object' && f != null ? (f as Record<string, unknown>).roleKey : null;
        return typeof roleKey === 'string' ? [roleKey] : [];
      }),
      unfillableRoleKeys: strings(d.unfillable),
      hires: num(d.hires) ?? 0,
      error: typeof d.error === 'string' ? d.error : null,
    };
  }
  return null;
}

/**
 * A few words for each lane-gap reason code — a LABEL, not a repair.
 *
 * The repair instructions live once, in the API's `describeLaneStaffing`, and reach this
 * report as the sweep's own `summary`; this map only makes the reason code readable inline.
 */
export const LANE_GAP_GLOSS: Record<string, string> = {
  lane_unstaffed: 'no requirements and no staffed agents, so it authorises nobody',
  lane_agents_not_role_capable: 'it has agents, but none maps to a role it authorises',
  shape_unmatched: 'its requirements are all scoped to ticket types or conditions its own tickets do not match',
};

/**
 * Turn the sweep's verdict into the sentence `managed_dispatch_refused` needs. PURE.
 *
 * The null case no longer counts feed rows. The verdict is a STATE, journalled when it
 * changes and read back by name through {@link stateAwareFeed} — so null means the sweep
 * has never recorded one for this project, not merely that the last 30 decisions were
 * about something else. Saying "in the last 30" of a deduped decision is how a report
 * turns its own noise fix into a fabricated contradiction.
 */
export function describeStaffingVerdict(verdict: BoardStaffingVerdict | null): string {
  const contradiction = 'which contradicts this cohort — two halves of the platform answering the same question about the same board differently, and THAT is the defect to chase, not the tickets.';
  if (verdict == null) {
    return `The manager staffs unfilled board roles itself every pass, and it has NEVER journalled a board-staffing verdict for this project — every sweep found nothing to staff, ${contradiction}`;
  }
  if (verdict.error) {
    return `The board-staffing sweep FAILED at ${verdict.at}: ${verdict.error}. Nothing was staffed, so this cohort is UNEXPLAINED rather than unstaffable — fix the read before touching a ticket.`;
  }
  const parts: string[] = [];
  if (verdict.unauthorizedLanes.length > 0) {
    const n = verdict.unauthorizedLanes.length;
    const worst = verdict.unauthorizedLanes.slice(0, 3)
      .map((l) => `'${l.laneKey ?? '(unnamed lane)'}' holding ${l.ticketCount} (${LANE_GAP_GLOSS[l.reason] ?? l.reason}${l.unmappedAgents.length ? `: ${l.unmappedAgents.join(', ')}` : ''})`)
      .join('; ');
    parts.push(`The sweep at ${verdict.at} named ${n} stage${n === 1 ? '' : 's'} that authorise NO role at all: ${worst}. Hiring cannot fix those — there is no role to staff, so each lane needs a required role or a staffed agent before anything in it can move.`);
  }
  if (verdict.unfillableRoleKeys.length > 0) {
    parts.push(`It could not fill ${verdict.unfillableRoleKeys.join(', ')} — an unrecognised role key, or the hire budget was spent.`);
  }
  if (verdict.filledRoleKeys.length > 0) {
    parts.push(`It DID fill ${verdict.filledRoleKeys.join(', ')}${verdict.hires > 0 ? ` (${verdict.hires} hired)` : ''}, so re-read the cohort after the next pass before acting on it.`);
  }
  if (parts.length === 0) {
    parts.push(`The sweep ran at ${verdict.at} and reported no unfilled role and no unauthorised lane, ${contradiction}`);
  }
  return parts.join(' ');
}

/** Group the activity feed by (type, summary) — the shape a retry loop makes. */
interface RepeatedAction {
  actionType: string;
  summary: string;
  count: number;
  firstAt: string;
  lastAt: string;
  tickets: string[];
}

export function repeatedActions(actions: readonly ManagerAction[]): RepeatedAction[] {
  const byKey = new Map<string, RepeatedAction>();
  // The feed arrives newest-first, so first/last are assigned by comparison rather than
  // by arrival order — a report that mislabels which end is recent is worse than none.
  for (const a of actions) {
    const key = `${a.actionType}|${a.summary}`;
    const found = byKey.get(key);
    const ticket = a.ticketKey ?? (a.taskId != null ? `#${a.taskId}` : null);
    if (!found) {
      byKey.set(key, {
        actionType: a.actionType,
        summary: a.summary,
        count: 1,
        firstAt: a.createdAt,
        lastAt: a.createdAt,
        tickets: ticket ? [ticket] : [],
      });
      continue;
    }
    found.count += 1;
    if (a.createdAt < found.firstAt) found.firstAt = a.createdAt;
    if (a.createdAt > found.lastAt) found.lastAt = a.createdAt;
    if (ticket && !found.tickets.includes(ticket)) found.tickets.push(ticket);
  }
  return [...byKey.values()].sort((a, b) => b.count - a.count);
}
