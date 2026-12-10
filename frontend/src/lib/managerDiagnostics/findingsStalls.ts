/**
 * Findings about what the manager has given up on and whether it SEES its whole problem:
 * block 5 (the stuck register) and block 5b (the full-coverage census + systemic findings).
 */
import { capText } from '@builderforce/diagnostics-report';
import { formatAge } from '../duration';
import { CONCENTRATED_COHORT_SHARE, NEVER_ATTEMPTED_AFTER_MS, RUN_STARTING_REMEDIES, watchedMs } from './findingTables';
import type { FindingsContext } from './findingsContext';
import { autoStaffGrant, share } from './format';
import { describeStaffingVerdict, stateAwareFeed, summarizeBoardStaffing } from './summaries';

export function stallFindings(ctx: FindingsContext): void {
  const { input } = ctx;
  const { critical, warning, info } = ctx.out;
  const { overview, stalls } = input;
  const { policy, stats } = overview;

  // ── 5. What the manager has given up on / cannot get past ──
  if (stalls == null) {
    warning.push({
      severity: 'warning',
      code: 'stall_register_unavailable',
      text: `The stuck-ticket register could not be loaded${input.stallsError ? ` (${input.stallsError})` : ''}, so this report cannot say what is stalled or what the manager has tried.`,
    });
  } else {
    const stuck = stalls.rows.length;
    if (stats.total > 0 && stuck >= stats.total / 2) {
      critical.push({
        severity: 'critical',
        code: 'stall_saturation',
        text: `${share(stuck, stats.total)} open tickets are on the stuck register. At that share the backlog is not "some tickets blocked" — the delivery loop itself is not turning. Top causes: ${stalls.byCause.slice(0, 3).map((c) => `${c.cause} ×${c.count}`).join(', ') || '(none recorded)'}.`,
      });
    }
    if (stalls.escalated > 0) {
      critical.push({
        severity: 'critical',
        code: 'escalations_pending',
        text: `${stalls.escalated} ticket${stalls.escalated === 1 ? ' has' : 's have'} been handed back to a HUMAN — the manager tried its own remedy ${stalls.maxAttempts} times without the ticket moving and stopped retrying. Nothing further happens on these until a person acts.`,
      });
    }
    const livelocked = stalls.rows.filter((r) => !r.escalatedAt && r.attempts >= stalls.maxAttempts);
    if (livelocked.length > 0) {
      warning.push({
        severity: 'warning',
        code: 'remedy_livelock',
        text: `${livelocked.length} ticket${livelocked.length === 1 ? ' is' : 's are'} at or past the ${stalls.maxAttempts}-attempt ceiling without being escalated — the same remedy is being re-applied to a ticket it has already failed to move.`,
      });
    }
    // The OPPOSITE failure, and the harder one to see: a row nothing has ever been
    // tried on. `attempts` only advances when a remedy actually ran, so a remedy the
    // pass keeps skipping leaves the row at 0 forever — it never reaches the
    // escalation ceiling either, so it is neither worked nor handed to a human.
    //
    // Qualified on how long THE REGISTER has watched the row (see
    // NEVER_ATTEMPTED_AFTER_MS), never on the ticket's idle age: a row discovered this
    // minute on a ticket idle for a month is the manager working correctly, and reporting
    // it as a critical sends a person to look at nothing.
    const neverAttempted = stalls.rows.filter(
      (r) => r.attempts === 0 && !r.lastAttemptAt && !r.escalatedAt
        && RUN_STARTING_REMEDIES.has(r.remedy) && watchedMs(r) > NEVER_ATTEMPTED_AFTER_MS,
    );
    if (neverAttempted.length > 0) {
      const byRemedy = new Map<string, number>();
      for (const r of neverAttempted) byRemedy.set(r.remedy, (byRemedy.get(r.remedy) ?? 0) + 1);
      const longest = neverAttempted.reduce((a, b) => (watchedMs(b) > watchedMs(a) ? b : a));
      critical.push({
        severity: 'critical',
        code: 'remedy_never_attempted',
        // States the WATCHED span, because that is the number the claim rests on. The
        // ticket's idle age says nothing about whether the manager has skipped it.
        text: `${neverAttempted.length} stuck ticket${neverAttempted.length === 1 ? ' has' : 's have'} a remedy that has NEVER been attempted (attempts=0) despite the register re-observing ${neverAttempted.length === 1 ? 'it' : 'them'} for up to ${formatAge(watchedMs(longest))} — ${[...byRemedy.entries()].map(([k, n]) => `${k} ×${n}`).join(', ')}. Each of these remedies has to start a run, and every pass has skipped them: because an attempt that never happened cannot fail, the ${stalls.maxAttempts}-attempt escalation ceiling is never reached either, so nothing is worked AND nothing is handed to a human.`,
      });
    }
  }

  // ── 5b. Does the manager actually SEE its whole problem? ──
  //
  // These are the findings that judge the manager's own execution rather than the
  // backlog's health. The failure they exist to catch is the one that hid for weeks: a
  // register that looked complete, ranked the wrong cause first, and had no field
  // anywhere saying how much of the problem it had actually looked at.
  // `undefined` means the caller never asked for a census; `null` means it asked and the
  // read failed. Only the second is a finding — reporting the first would fire on every
  // caller that predates the census and drown the real signal in false warnings.
  const census = input.census ?? null;
  if (census == null && input.census === null) {
    warning.push({
      severity: 'warning',
      code: 'census_unavailable',
      text: `The full-coverage stall census could not be loaded${input.censusError ? ` (${input.censusError})` : ''}. Everything said about stall causes below therefore comes from the stuck register ALONE, which is bounded by what deep triage has diagnosed — treat its cause ranking as a sample, not a count.`,
    });
  } else if (census != null) {
    // Coverage: the register is a sample of the census, and the report must say by how
    // much before anyone reasons about the cause ranking.
    if (census.stalled > 0 && census.deepDiagnosed < census.stalled) {
      const pct = Math.round((census.deepDiagnosed / census.stalled) * 100);
      const severe = pct < 25;
      (severe ? critical : warning).push({
        severity: severe ? 'critical' : 'warning',
        code: 'triage_coverage_gap',
        text: `${census.stalled} tickets are stalled but only ${census.deepDiagnosed} (${pct}%) have been diagnosed in depth — the stuck register below is a SAMPLE of that size. Deep triage is capped per project per pass, so at this ratio the register's cause ranking can disagree with reality: rank causes from the census block, not from the register.`,
      });
    }
    // ── THE MANAGED-DISPATCH CONTRACT ────────────────────────────────────────────
    // On a lifecycle-managed board every run must be attributed to a role the stage
    // authorises. When no authorised role resolves to an agent, NOTHING can dispatch —
    // and for weeks that state was reported as a generic staffing problem (`no_agent` /
    // `will_run`), because neither the gate nor the census modelled it. Measured on
    // project 11: every autonomous dispatcher was being refused, the refusal threw
    // before an execution row existed so no failure was ever counted, and the breaker
    // never engaged. This finding is the regression detector for that: on a healthy
    // managed board its count is ZERO.
    const managedCohort = census.cohorts.find((c) => c.cause === 'managed_no_role');
    if (managedCohort && managedCohort.count > 0) {
      critical.push({
        severity: 'critical',
        code: 'managed_dispatch_refused',
        // The manager now staffs the board's unfilled roles ITSELF, once per pass, ahead of
        // every discretionary stage (`staffUnfilledLanes.ts`) — so a cohort that persists is
        // no longer "somebody needs to staff this", it is "staffing ran and could not fix
        // it". The advice has to say which, or a reader does work the platform already did.
        //
        // And it must say it HERE. This used to end with "look for an 'assign' decision
        // naming the roles it could not fill" — an instruction to go and read the last
        // prose section of a report that, on the board this finding was written for, did
        // not survive being pasted anywhere. The verdict is on the wire either way; the
        // only question was whether the finding quotes it or points at it.
        text: `${managedCohort.count} ticket${managedCohort.count === 1 ? '' : 's'} on this lifecycle-managed board cannot dispatch at all: their stage authorises roles, but none resolves to an agent, so no run can be role-attributed and the dispatcher refuses every attempt. Assigning owners will NOT fix it — on a managed board the assignee is the Coordinator, never the executor. ${describeStaffingVerdict(summarizeBoardStaffing(stateAwareFeed(overview)))} Example tickets: ${managedCohort.sampleTaskIds.join(', ')}.`,
      });
    }

    // ── A LANE NOBODY CONFIGURED IS NOT A STAFFING FAILURE ──────────────────────
    // Split out of `managed_dispatch_refused` (0386) because the two demand opposite
    // actions and the larger one was hiding the smaller. Measured on project 11: 306
    // tickets read `managed_no_role`, of which 309 board-wide sat in `backlog`/`blocked` —
    // lanes that declare no role and staff no agent, so there was never a role to fill.
    // This finding also has to say whether the manager was ALLOWED to fix it, or a reader
    // cannot tell a withheld permission from a broken remedy.
    const unconfigured = census.cohorts.find((c) => c.cause === 'lane_unconfigured');
    if (unconfigured && unconfigured.count > 0) {
      critical.push({
        severity: 'critical',
        code: 'lane_unconfigured',
        text: `${unconfigured.count} ticket${unconfigured.count === 1 ? ' sits' : 's sit'} in a stage that authorises NO role at all — it declares no required role and has no agent staffed to it, so on this lifecycle-managed board nothing in it can ever be dispatched. This is NOT a role that failed to bind (that is managed_dispatch_refused, which the manager can staff its way out of); there is no role, so there is nothing to staff. ${autoStaffGrant(policy)} See the board-staffing block for which stages, and Example tickets: ${unconfigured.sampleTaskIds.join(', ')}.`,
      });
    }

    // The concentration finding — the one that reframes remediation entirely.
    const top = census.cohorts[0];
    if (top && census.stalled > 0 && top.count >= census.stalled * CONCENTRATED_COHORT_SHARE) {
      critical.push({
        severity: 'critical',
        code: 'stall_cause_concentrated',
        text: `${top.count} of ${census.stalled} stalled tickets (${Math.round((top.count / census.stalled) * 100)}%) share ONE cause: ${top.cause}. A cohort that size is a single platform or configuration defect, not N independent ticket problems — per-ticket remedies cannot clear it, because the cohort outruns the per-pass budget every pass. Fix the shared cause; example tickets: ${top.sampleTaskIds.join(', ')}.`,
      });
    }
    // Did the manager DO the thing it is supposed to do about a large cohort?
    const systemicWorthy = census.cohorts.filter((c) => c.count >= 12);
    if (systemicWorthy.length > 0 && census.findings.length === 0) {
      critical.push({
        severity: 'critical',
        code: 'systemic_never_raised',
        text: `${systemicWorthy.length} stall cohort${systemicWorthy.length === 1 ? ' is' : 's are'} large enough to be a platform defect (${systemicWorthy.map((c) => `${c.cause} ×${c.count}`).join(', ')}), but the manager has raised NO systemic finding. The stage that turns a cohort into a root cause and a ticket is either not running or failing silently — check for 'systemic' rows in the decision feed.`,
      });
    }
    for (const f of census.findings) {
      if (f.createdTaskId == null) {
        warning.push({
          severity: 'warning',
          code: 'systemic_finding_unticketed',
          text: `The manager diagnosed a platform defect (${f.cause}, ${f.ticketCount} tickets) but could NOT open a ticket for it, so the finding has no owner and no place on the board. Its remediation: ${capText(f.remediation, 200)}`,
        });
        continue;
      }
      info.push({
        severity: 'info',
        code: 'systemic_finding_open',
        text: `Platform finding open: ${f.ticketCount} tickets stalled on ${f.cause} → ticket ${f.createdTaskKey ?? `#${f.createdTaskId}`} (${f.source === 'ai' ? 'model-diagnosed' : 'measured fallback'}). Root cause: ${capText(f.summary, 220)}`,
      });
    }
  }
}
