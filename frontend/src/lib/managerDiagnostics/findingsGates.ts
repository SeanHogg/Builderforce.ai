/**
 * Findings about the gates that HOLD finished work and the manager's own conduct: blocks
 * 6 (PR retirement, merge authority, the sign-off gate), 7 (repeating itself) and 8
 * (context that changes how the rest reads).
 */
import { capText } from '@builderforce/diagnostics-report';
import type { FindingsContext } from './findingsContext';
import { share, tri } from './format';
import { REPEAT_FINDING_THRESHOLD } from './model';
import { repeatedActions, summarizeSignoffs } from './summaries';

export function gateFindings(ctx: FindingsContext): void {
  const { input, workspaceTier } = ctx;
  const { critical, warning, info } = ctx.out;
  const { overview, stalls } = input;
  const { policy, config, stats, actions, directives } = overview;

  // ── 6. Policy gates that HOLD finished work (a full backlog with nothing shipping) ──
  // The merge queue's retirements, once they stop being a handful. This is WORK, not a
  // fault — but it is work assigned to nobody, and it accrues silently in a decision feed
  // where it reads as the manager being busy rather than as a queue for a person.
  const blockedCount = stats.blockedPullRequests ?? 0;
  if (blockedCount > 0) {
    const closable = (overview.blockedPrs ?? []).filter((p) => p.taskStatus === 'done').length;
    warning.push({
      severity: 'warning',
      code: 'prs_awaiting_human',
      text: `${blockedCount} open pull request${blockedCount === 1 ? '' : 's'} ${blockedCount === 1 ? 'has' : 'have'} been retired to a HUMAN — the manager exhausted its retry ceiling and will not touch ${blockedCount === 1 ? 'it' : 'them'} on any future pass. Nothing here moves without a person. They are listed below ranked by the business value of the ticket each would deliver${closable > 0 ? `, and at least ${closable} of the listed ones can simply be CLOSED: their ticket is already done, so the branch is litter` : ''}.`,
    });
  }
  if (!policy.allowAutoMerge && stats.openPullRequests > 0) {
    warning.push({
      severity: 'warning',
      code: 'merge_withheld',
      text: `${stats.openPullRequests} pull request${stats.openPullRequests === 1 ? ' is' : 's are'} open and unattended merge is NOT granted (project tier: ${tri(config?.allowAutoMerge)} · workspace tier: ${tri(workspaceTier('allowAutoMerge'))}). The manager can prepare a PR but cannot land it, so finished work accumulates unmerged.`,
    });
  }
  const awaitingSignoff = stalls?.byCause.find((c) => c.cause === 'awaiting_signoff')?.count ?? 0;
  const signoffs = summarizeSignoffs(actions);
  if (policy.requireSignoffToComplete && (awaitingSignoff > 0 || signoffs.heldTickets > 0)) {
    warning.push({
      severity: 'warning',
      code: 'signoff_gate',
      // The register counts tickets whose STALL cause is awaiting_signoff; the feed
      // counts tickets the gate held this window. They routinely disagree by an order
      // of magnitude (a ticket held every pass is not necessarily idle long enough to
      // be "stalled"), and reporting only the first made the gate look marginal.
      text: `The effective policy requires UNANIMOUS sign-off before a ticket can complete or merge. ${awaitingSignoff} ticket${awaitingSignoff === 1 ? ' is' : 's are'} on the stuck register for it, and the gate held ${signoffs.heldTickets} ticket${signoffs.heldTickets === 1 ? '' : 's'} in the last ${actions.length} decisions. Every unfilled role on a ticket is a hard stop.`,
    });
  }
  // Every finding below is conditioned on the gate being ON: with
  // requireSignoffToComplete off, an outstanding slot is advisory and is not what is
  // holding the ticket, so reporting it as a cause would send the reader after the
  // wrong thing. A pattern claim also needs more than one decision to stand on —
  // hence the two-ticket floor on the "never" findings, which are about a WINDOW.
  if (policy.requireSignoffToComplete) {
    // THE contradiction operators hit: the feed says "waiting on N required sign-offs"
    // while the ticket shows no assignee. Both are true — a required participation slot
    // is not the ticket's owner — and only this finding says so.
    if (signoffs.unstaffed > 0) {
      critical.push({
        severity: 'critical',
        code: 'signoff_roles_unstaffed',
        text: `${signoffs.unstaffed} required sign-off slot${signoffs.unstaffed === 1 ? '' : 's'} across the held tickets have NO assignee at all${signoffs.unassignedRoles.length ? ` (${signoffs.unassignedRoles.map((r) => `${r.role} ×${r.count}`).join(', ')})` : ''}. This is why a ticket can read "waiting on 10 of 10 sign-offs" while its assignee column is empty: the manifest slot is a required ROLE, not the ticket's owner, and an unstaffed role is a hard stop no agent can clear. Staff the role (project roster / role assignments) or waive the slot — nothing else moves these.`,
      });
    }
    if (signoffs.humanOwed > 0) {
      warning.push({
        severity: 'warning',
        code: 'signoff_owed_by_human',
        text: `${signoffs.humanOwed} required sign-off slot${signoffs.humanOwed === 1 ? ' is' : 's are'} owed by a PERSON, not an agent${signoffs.waitingOnPeople.length ? ` (${signoffs.waitingOnPeople.map((p) => `${p.who} ×${p.count}`).join(', ')})` : ''}. The manager can only dispatch agents, so it cannot drive these — they wait until the named person signs off on the ticket's Sign-off & Accountability tab.`,
      });
    }
    if (signoffs.attestationExhausted > 0) {
      critical.push({
        severity: 'critical',
        code: 'signoff_agent_never_answers',
        // The advice used to end "no number of further asks will change this — these slots
        // need a human". That was true of a silence counted against a WORKING ask, and false
        // of the 108 slots measured on 2026-07-28, every one of which had been counted while
        // the instruction named a tool the agent did not have. A counted silence is now
        // scoped to the ask that earned it (`signoffContract.ts`), so the first thing to
        // check is whether the ask was answerable — not whether the agent is broken.
        text: `${signoffs.attestationExhausted} required sign-off slot${signoffs.attestationExhausted === 1 ? ' is' : 's are'} owed by an agent that has finished every run it was given WITHOUT recording a verdict, so the manager has stopped asking. This is not a dispatch failure — the runs completed successfully. FIRST check whether the ask was answerable at all: an instruction naming a tool the agent does not have produces exactly this signature, and twice it has. Silences are counted per ask contract, so fixing the instruction re-arms these slots automatically on the next pass. If the ask IS sound and the agent still will not answer, the slots need a human: record the verdict, waive the role, or replace the agent. They are subtracted from the agent-owed count below, so that number is what the manager can still act on.`,
      });
    }
    if (signoffs.heldTickets >= 2 && signoffs.askedTickets === 0) {
      critical.push({
        severity: 'critical',
        code: 'signoff_never_asked',
        text: `The gate held ${signoffs.heldTickets} tickets in this window and dispatched NOBODY to sign off on any of them. Holding without asking is a closed loop: the tickets are re-evaluated every pass, the same roles stay outstanding, and no verdict can ever arrive.`,
      });
    }
    if (signoffs.heldTickets >= 2 && signoffs.requiredTotal > 0 && signoffs.satisfiedTotal === 0) {
      critical.push({
        severity: 'critical',
        code: 'signoff_never_satisfied',
        text: `Across the held tickets, ${signoffs.requiredTotal} required sign-off slots have been counted and ZERO are satisfied. A gate that has never once opened is not a gate that is close to opening — check that reviewers are recording verdicts against the ticket's LANE (a verdict recorded with no lane matches no lane-scoped slot).`,
      });
    }
  }
  if (stats.flagged > 0) {
    warning.push({
      severity: 'warning',
      code: 'coverage_flagged',
      text: `${share(stats.flagged, stats.total)} open tickets are flagged for unmet role/reviewer coverage. Those tickets cannot satisfy a sign-off gate until the manager staffs them.`,
    });
  }

  // ── 7. Is the manager repeating itself? ──
  const repeats = repeatedActions(actions).filter((r) => r.count >= REPEAT_FINDING_THRESHOLD);
  if (repeats.length > 0) {
    const top = repeats[0];
    warning.push({
      severity: 'warning',
      code: 'decision_loop',
      text: `The activity feed is repeating: "${capText(top.summary, 160)}" (${top.actionType}) appears ${top.count}× in the last ${actions.length} decisions${top.tickets.length ? ` on ${top.tickets.slice(0, 3).join(', ')}` : ''}. A decision re-taken every pass is a loop the manager cannot exit on its own.`,
    });
  }
  if (actions.length === 0 && stats.total > 0) {
    warning.push({
      severity: 'warning',
      code: 'no_decisions',
      text: `The manager has recorded NO decisions for this project despite ${stats.total} open tickets — passes are either not running or exiting before they journal anything.`,
    });
  }

  // ── 8. Context that changes how the rest reads ──
  if (policy.managerKind === 'system') {
    info.push({
      severity: 'info',
      code: 'manager_unassigned',
      text: 'No manager is designated, so passes run as the built-in system service. Everything above still applies; the owner column on the pass cards will read "System service".',
    });
  }
  const activeDirectives = directives.filter((d) => d.status === 'active');
  if (activeDirectives.length > 0) {
    info.push({
      severity: 'info',
      code: 'standing_directives',
      text: `${activeDirectives.length} standing coaching directive${activeDirectives.length === 1 ? '' : 's'} reshape${activeDirectives.length === 1 ? 's' : ''} every pass (listed below). A stale or over-broad directive is a real cause of odd manager behaviour.`,
    });
  }
}
