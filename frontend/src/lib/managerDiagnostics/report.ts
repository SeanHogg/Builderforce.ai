/**
 * Build the full AI Manager diagnostics report: the section provider
 * ({@link managerDiagnosticsSections}) and the one-builder call with its JSON appendix.
 */
import {
  REPORT_BUDGET_CHARS,
  capText,
  diagnosticsReport,
  line,
  type DiagnosticsContext,
  type DiagnosticsSection,
} from '@builderforce/diagnostics-report';
import { formatAge } from '../duration';
import { managerFindings } from './findings';
import { share, stampWithAge } from './format';
import { MANAGER_CRON_PERIOD_MS, STALE_RUN_TASK_MS, passesByRunTask, type ManagerDiagnosticsInput } from './model';
import { formatActivity, formatCensus, formatDigest, formatStalls } from './renderFeeds';
import { formatLimits, formatPasses, formatPolicy, formatSignoffs } from './renderState';
import {
  LANE_GAP_GLOSS,
  stateAwareFeed,
  summarizeBoardStaffing,
  summarizePassLimits,
  summarizeSignoffs,
} from './summaries';

/**
 * Build the full AI Manager diagnostics report.
 *
 * Order: environment → findings → manager identity → policy fold → limits → sign-off →
 * autonomy → TODAY's throughput → backlog health → passes → census → stuck register →
 * decision feed → directives → raw JSON. Answer first, evidence second, appendix last —
 * so a report that IS truncated by whatever it is pasted into loses the appendix rather
 * than the diagnosis.
 *
 * Throughput sits ahead of backlog health deliberately: everything after it describes
 * what the backlog IS, and none of that is readable until you know whether it is moving.
 */
export function buildManagerDiagnosticsReport(
  input: ManagerDiagnosticsInput,
  ctx: DiagnosticsContext,
): string {
  const { overview, stalls } = input;
  const { actions } = overview;
  return diagnosticsReport(ctx, managerDiagnosticsSections(input, ctx), {
    banner: '=== BUILDERFORCE AI MANAGER DIAGNOSTICS ===',
    environment: [['projectId', input.projectId]],
    // The appendix. `backlog`, `actions` and the stall rows are the unbounded parts of the
    // payload and are all rendered above, so they are what gets dropped when keeping them
    // would push the WHOLE report past the budget — every computed block survives.
    payload: {
      data: {
        projectId: input.projectId, overview, stalls,
        census: input.census ?? null, digest: input.digest ?? null,
      },
      note: `(rows elided: the full report would exceed ${REPORT_BUDGET_CHARS} characters. Every computed block above is intact.)`,
      compact: () => ({
        projectId: input.projectId,
        overview: {
          ...overview,
          backlog: `<elided: ${overview.backlog.length} ranked backlog rows — re-fetch GET /api/manager/${input.projectId}>`,
          actions: `<elided: ${actions.length} decisions — see the decision feed above>`,
        },
        stalls: stalls == null ? null : {
          ...stalls,
          rows: `<elided: ${stalls.rows.length} stuck tickets — see the stuck register above, or re-fetch GET /api/manager/${input.projectId}/stalls>`,
        },
        // The census survives compaction WHOLE: it is small (one row per CAUSE, not per
        // ticket) and it is the block a reader most needs when everything else is trimmed.
        census: input.census ?? null,
        // The digest survives whole for the same two reasons: it is bounded by construction
        // (counters plus a sampled handful of rows) and it is the block that says whether
        // any of the state below is actually moving.
        digest: input.digest ?? null,
      }),
    },
  });
}

/** The AI Manager report as SECTIONS (the one builder renders them): findings → manager identity → policy →
 *  limits → sign-off → autonomy → throughput → backlog → staffing → passes → census → stuck register →
 *  decision feed → directives. */
export function managerDiagnosticsSections(
  input: ManagerDiagnosticsInput,
  ctx: DiagnosticsContext,
): DiagnosticsSection[] {
  const { overview, stalls } = input;
  const { policy, config, tenantPolicy, tenantConfig, stats, autonomy, runTasks, actions, directives } = overview;
  // ONE instant for the whole report, taken from the capture stamp so the builder stays
  // pure. An unparseable stamp degrades every age to "unknown" rather than to a lie.
  const parsed = Date.parse(ctx.capturedAt);
  const nowMs = Number.isFinite(parsed) ? parsed : null;

  const sections: DiagnosticsSection[] = [];
  let out: string[] = [];
  // Open the next section: `out` is the lines array of the section just pushed, so the last
  // section is complete as it is written and needs no closing call.
  const section = (id: string): void => {
    out = [];
    sections.push({ id, lines: out });
  };
  section('findings');

  const findings = managerFindings(input, nowMs);
  out.push(`-- Findings (${findings.length}) --`);
  out.push('Derived from the data below, most actionable first. Codes are stable and greppable.');
  if (findings.length === 0) {
    out.push('(nothing detected — managing is enabled, passes are completing, and no gate is holding the backlog)');
  }
  for (const f of findings) out.push(`[${f.severity}] ${f.code}: ${f.text}`);
  out.push('');

  section('manager');
  out.push('-- Manager --');
  out.push(line('managerRef', policy.managerRef));
  out.push(line('managerKind', policy.managerKind));
  out.push(line('managerType', policy.managerType));
  out.push(line('lastRunAt', stampWithAge(stats.lastRunAt, nowMs)));
  out.push(line('expected cron cadence', `~${formatAge(MANAGER_CRON_PERIOD_MS)}`));
  out.push('');

  section('policy');
  out.push('-- Effective policy (built-in default ← workspace ← this project) --');
  out.push('Effective value first, then the tier values that produced it. "inherit" = the tier');
  out.push('expresses no opinion; the authority gates resolve MOST-RESTRICTIVE-wins, not');
  out.push('nearest-tier-wins, so an effective "no" can come from either tier.');
  out.push(...formatPolicy(policy, config, tenantPolicy, tenantConfig));
  out.push('');

  section('limits');
  out.push('-- Operating limits (as the passes themselves reported) --');
  out.push('The policy above says what the manager MAY do; these say how much of it fits in');
  out.push('one pass. A capability that is enabled still leaves a 600-ticket backlog untouched');
  out.push('if every pass stops at its cap, and a remedy that must start a run does nothing at');
  out.push('all on a pass that does not own dispatch. Read from the journalled decisions, so an');
  out.push('unreported value means these decisions did not carry it — not that it is unlimited.');
  // The STANDING verdict first — the ceiling picture is journalled when it changes, so a
  // window scan alone reports "(not reported)" on every pass that changed nothing.
  out.push(...formatLimits(summarizePassLimits(stateAwareFeed(overview))));
  out.push('');

  section('sign-off');
  out.push('-- Sign-off gate --');
  out.push('requireSignoffToComplete gates completion AND merge on every REQUIRED role slot');
  out.push('being satisfied. A role slot is not the ticket\'s assignee: a ticket can show an');
  out.push('empty assignee column and still owe ten sign-offs. What matters for whether the');
  out.push('manager can do anything is WHO owes each slot — an agent it can dispatch, a person');
  out.push('it cannot, or nobody at all (which no dispatch can ever clear).');
  out.push(...formatSignoffs(summarizeSignoffs(actions), actions.length));
  out.push('');

  section('autonomy');
  out.push('-- Autonomy health (tenant-wide) --');
  out.push(line('tokenBlocked', autonomy.tokenBlocked));
  out.push(line('reason', autonomy.reason));
  out.push(line('effectivePlan', autonomy.effectivePlan));
  out.push('');

  // Movement BEFORE state. Every block below this one describes what the backlog IS;
  // this is the only one that says whether it is going anywhere, and a reader who learns
  // that nothing has finished in two days reads all of it differently.
  section('throughput');
  out.push('-- Today (throughput: what actually got done) --');
  out.push('The only MOVEMENT block in this report — everything below describes state. Each');
  out.push('headline number carries yesterday beside it because a bare zero cannot be read:');
  out.push('0 finished is a quiet morning if yesterday was 1 and a stopped loop if it was 14.');
  out.push('The window is the READER\'s local day (the browser\'s UTC offset is sent), so it');
  out.push('matches what the Manager page showed the person who captured this.');
  if (input.digest == null) {
    out.push(`(unavailable${input.digestError ? `: ${input.digestError}` : ''} — this is NOT the same as "nothing got done")`);
  } else {
    out.push(...formatDigest(input.digest));
  }
  out.push('');

  section('backlog');
  out.push('-- Backlog health (open, non-archived, non-system tickets) --');
  out.push(line('total', stats.total));
  out.push(line('unscored', share(stats.unscored, stats.total)));
  out.push(line('unranked', share(stats.unranked, stats.total)));
  out.push(line('undated', share(stats.undated, stats.total)));
  out.push(line('unowned', share(stats.unowned, stats.total)));
  out.push(line('flagged (unmet role coverage)', share(stats.flagged, stats.total)));
  out.push(line('openPullRequests', stats.openPullRequests));
  out.push('');

  // ── WHY MANAGED TICKETS CANNOT DISPATCH ──────────────────────────────────────────
  // Above the PR pile, the register and the feed ON PURPOSE. This block is the answer to
  // the largest cohort a managed board can carry, and it used to exist ONLY as one row in
  // the decision feed — the last prose section, behind ~100 rows of appendix. On project 11
  // the report ran past 50k characters and the answer was reliably the part that got cut.
  const staffing = summarizeBoardStaffing(stateAwareFeed(overview));
  section('staffing');
  out.push('-- Board staffing (why managed tickets can or cannot dispatch) --');
  out.push('On a lifecycle-managed board every run must be attributed to a role the stage');
  out.push('authorises. The manager sweeps the whole board for unbindable roles once per pass,');
  out.push('ahead of every discretionary stage — this is that sweep\'s own verdict. It is');
  out.push('journalled when it CHANGES, not every pass, so an older timestamp means the answer');
  out.push('has held — not that the sweep stopped. An empty one beside a large');
  out.push('managed_no_role cohort is a CONTRADICTION, not a clean bill.');
  if (staffing == null) {
    out.push('(the sweep has never journalled a verdict for this project — it found nothing to staff on every pass since the board was created, or it has never run)');
  } else {
    out.push(line('reported at', stampWithAge(staffing.at, nowMs)));
    out.push(line('error', staffing.error ?? '(none)'));
    out.push(line('roles that bind to no agent', staffing.unfilledRoleKeys.join(', ') || '(none)'));
    out.push(line('roles it filled this pass', staffing.filledRoleKeys.join(', ') || '(none)'));
    out.push(line('roles it could NOT fill', staffing.unfillableRoleKeys.join(', ') || '(none)'));
    out.push(line('hires made', staffing.hires));
    out.push('');
    out.push('stages that authorise NO role (no role to staff — a human must configure these):');
    if (staffing.unauthorizedLanes.length === 0) out.push('  (none reported)');
    for (const l of staffing.unauthorizedLanes) {
      out.push(`  ${l.laneKey ?? '(unnamed lane)'}  holding=${l.ticketCount}  reason=${l.reason} — ${LANE_GAP_GLOSS[l.reason] ?? 'unrecognised reason code'}`);
      if (l.unmappedAgents.length) out.push(`      agents to give a job role: ${l.unmappedAgents.join(', ')}`);
    }
    out.push('');
    // The sweep's own sentence, which carries the repair instructions authored once in the
    // API (`describeLaneStaffing`) rather than restated here.
    out.push(`the sweep's own words: ${capText(staffing.summary, 1200)}`);
  }
  out.push('');

  // ── THE PILE THE MERGE QUEUE CREATES BY DESIGN ───────────────────────────────────
  // Retiring a PR to a human is the CORRECT end for a branch that cannot merge, and it
  // converts an invisible livelock into visible work. But `merge_blocked` is an entry in
  // a time-ordered decision feed, which cannot tell the one PR worth opening from the
  // three hundred that are not — so the pile is ranked here by the business value of the
  // ticket each PR would deliver, the same way the board ranks everything else.
  const blocked = overview.blockedPrs ?? [];
  const blockedTotal = stats.blockedPullRequests ?? blocked.length;
  if (blockedTotal > 0) {
    out.push(`-- Pull requests waiting on a PERSON (${blockedTotal}) --`);
    out.push('The manager tried these to its ceiling and STOPPED — no further pass will touch');
    out.push('them. Highest-value ticket first, which is the order to work them in. A row whose');
    out.push('ticket already reads done is a bulk-close candidate: the work landed another way');
    out.push('and the branch is just litter.');
    for (const [i, p] of blocked.entries()) {
      const bv = p.businessValue == null ? 'bv=?' : `bv=${p.businessValue}`;
      const done = p.taskStatus === 'done' ? '  [ticket already DONE — close this PR]' : '';
      out.push(`${String(i + 1).padStart(3)}. PR #${p.number ?? '?'}  ${bv}  ${p.reason ?? 'blocked'}  ${p.taskKey ?? '(no ticket)'}  ${(p.title ?? '').slice(0, 60)}${done}`);
      if (p.url) out.push(`       ${p.url}`);
    }
    if (blockedTotal > blocked.length) {
      out.push(`     … ${blockedTotal - blocked.length} more not listed (the endpoint returns the top ${blocked.length} by value).`);
    }
    out.push('');
  }

  section('passes');
  out.push(`-- Management passes (${runTasks.length} most recent) --`);
  out.push(`outcome=died means the card is open past the ${formatAge(STALE_RUN_TASK_MS)} reap threshold: the`);
  out.push('Worker was evicted mid-pass, so that pass never finished its work. This is what the');
  out.push('overview endpoint returned, not the project\'s whole pass history.');
  out.push(...formatPasses(runTasks, nowMs, passesByRunTask(overview.passes)));
  out.push('');

  section('census');
  out.push('-- Stall census (EVERY ticket) + platform findings --');
  out.push('The count, not a sample. The stuck register below is bounded by what deep triage');
  out.push('has had budget to diagnose (capped per project per pass), so its cause ranking can');
  out.push('disagree with this block — when they differ, THIS one is the distribution. A cohort');
  out.push('far larger than the per-pass budget cannot be cleared ticket-by-ticket at all, which');
  out.push('is why a large one is raised as a platform finding with its own ticket.');
  if (input.census == null) {
    out.push(`(unavailable${input.censusError ? `: ${input.censusError}` : ''} — this is NOT the same as "nothing is stalled")`);
  } else {
    out.push(...formatCensus(input.census));
  }
  out.push('');

  section('stuck-register');
  out.push('-- Stuck register (the per-ticket sample deep triage has worked) --');
  if (stalls == null) {
    out.push(`(unavailable${input.stallsError ? `: ${input.stallsError}` : ''} — this is NOT the same as "nothing is stuck")`);
  } else {
    out.push(...formatStalls(stalls, nowMs));
  }
  out.push('');

  section('decision-feed');
  out.push(`-- Decision feed (${actions.length} most recent) --`);
  out.push('What the overview endpoint returned, not the whole history — counts here are "of these');
  out.push(`${actions.length}", and GET /api/manager/${input.projectId}/activity?limit=200 goes further back.`);
  out.push(...formatActivity(actions));
  out.push('');

  section('directives');
  out.push(`-- Standing coaching directives (${directives.filter((d) => d.status === 'active').length} active of ${directives.length}) --`);
  if (directives.length === 0) out.push('(none)');
  for (const d of directives) {
    out.push(`- [${d.status}] ${d.projectId == null ? 'tenant-wide' : `project #${d.projectId}`} · created ${d.createdAt} · expires ${d.expiresAt ?? 'never'} · via ${d.source}`);
    out.push(`  ${capText(d.directive)}`);
  }
  out.push('');

  return sections;
}
