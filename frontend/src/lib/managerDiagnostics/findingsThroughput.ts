/**
 * Findings about whether anything actually got DONE (block 5c): today's throughput against
 * yesterday's, failing runs, an idle manager, and movement made only by people.
 */
import type { FindingsContext } from './findingsContext';

export function throughputFindings(ctx: FindingsContext): void {
  const { input } = ctx;
  const { critical, warning, info } = ctx.out;
  const { policy, stats } = input.overview;

  // ── 5c. Did anything actually get DONE? ──
  //
  // Every block above this one describes STATE. None of them can tell a large backlog
  // that is moving from one that has produced nothing in two days — which is the first
  // thing a person asks, and the question the Manager surface now leads with. These
  // findings are the report's half of that answer.
  //
  // `undefined` means the caller never asked for a digest; `null` means it asked and the
  // read failed. Only the second is a finding — and it is deliberately a warning rather
  // than a silent zero, because "nothing shipped" invented from a failed fetch would be
  // the most alarming line in the report and completely unfounded.
  const digest = input.digest ?? null;
  if (digest == null && input.digest === null) {
    warning.push({
      severity: 'warning',
      code: 'digest_unavailable',
      text: `Today's throughput could not be loaded${input.digestError ? ` (${input.digestError})` : ''}, so this report cannot say whether anything actually finished. Everything below describes the backlog's STATE, not its movement.`,
    });
  } else if (digest != null) {
    const { shipped, prs, runs, laneMoves } = digest.team;
    const producedToday = shipped.today + prs.merged.today + runs.completed + laneMoves.forward;
    const producedYesterday = shipped.yesterday + prs.merged.yesterday;

    // The headline. Two consecutive empty days with an open backlog is not a slow patch —
    // the loop is not turning, and every other finding in this report is downstream of it.
    if (producedToday === 0 && stats.total > 0) {
      const severe = producedYesterday === 0;
      (severe ? critical : warning).push({
        severity: severe ? 'critical' : 'warning',
        code: severe ? 'no_throughput_two_days' : 'no_throughput_today',
        text: severe
          ? `NOTHING has been produced today or yesterday: 0 tickets finished, 0 pull requests merged, 0 agent runs completed and 0 forward lane moves, against ${stats.total} open tickets. The delivery loop is not turning at all — treat every finding above as a candidate cause rather than as a detail.`
          : `Nothing has been produced yet today (0 finished, 0 merged, 0 runs completed, 0 forward lane moves) against ${stats.total} open tickets, though yesterday produced ${shipped.yesterday} finished and ${prs.merged.yesterday} merged. Either the day is young or something stopped overnight — compare lastRunAt above.`,
      });
    } else if (shipped.yesterday > 0 && shipped.today === 0 && prs.merged.today === 0) {
      warning.push({
        severity: 'warning',
        code: 'throughput_dropped',
        text: `Nothing has FINISHED today (0 tickets, 0 merges) although work is still moving (${laneMoves.forward} forward lane moves, ${runs.completed} runs completed) and yesterday finished ${shipped.yesterday}. Work is starting and not landing — check the sign-off gate and merge authority below.`,
      });
    }

    // Every run failing is a different problem from no runs at all, and the two are
    // indistinguishable in any count that only reports completions.
    // A MAJORITY failing is the same defect as all of them failing, and the old
    // `completed === 0` test could not see it: a board running 162 failures beside 16
    // completions reported nothing at all, because one run in ten succeeding was enough
    // to silence the finding. The rate is what matters, not the zero.
    const terminalRuns = runs.completed + runs.failed;
    if (runs.failed > 0 && terminalRuns > 0 && runs.failed >= terminalRuns / 2) {
      const pct = Math.round((runs.failed / terminalRuns) * 100);
      // Name the dominant cause rather than telling the reader to go and find it — the
      // rollup already knows, and "read the error messages" is the instruction that made
      // this a research project instead of a finding.
      const top = (runs.failureReasons ?? [])[0];
      const cause = top
        ? ` The dominant cause is ${top.reason} — ${top.label} — accounting for ${top.count} of them${top.platform ? ', which is the platform getting in the way rather than the work failing' : ''}.${top.sample ? ` Sample: “${top.sample}”` : ''}`
        : ' No failure-reason breakdown was returned, so the cause is unclassified — read the executions directly.';
      critical.push({
        severity: 'critical',
        code: runs.completed === 0 ? 'all_runs_failed_today' : 'most_runs_failed_today',
        text: `${pct}% of the agent runs that finished today FAILED (${runs.failed} failed, ${runs.completed} completed). This is not a staffing or scheduling problem — work is being dispatched and dying.${cause} Three consecutive failures also trip the per-ticket breaker (run_cap_exhausted), which then presents as a dispatch problem and sends the reader after the wrong cause.`,
      });
    }

    // The manager's OWN idleness, separated from the team's. A manager that took no
    // decision while deficits sit unfilled has not been throttled by the board — it has
    // not run, or it ran and found nothing it was permitted to do.
    const deficits = stats.unscored + stats.unranked + stats.unowned + stats.undated;
    if (digest.manager.decisions.today === 0 && deficits > 0 && policy.enabled) {
      warning.push({
        severity: 'warning',
        code: 'manager_idle_today',
        text: `The manager has journalled NO decisions today while ${deficits} backlog deficits (unscored/unranked/unowned/undated) are outstanding and managing is enabled. Yesterday it took ${digest.manager.decisions.yesterday}. Either no pass has run today (check lastRunAt) or every pass found nothing it was permitted to change.`,
      });
    }

    // Human-only movement is a quiet autonomy failure: the board looks alive on every
    // throughput chart while the agents contribute nothing.
    if (laneMoves.forward > 0 && laneMoves.byAgent === 0 && laneMoves.byHuman > 0) {
      warning.push({
        severity: 'warning',
        code: 'movement_all_human',
        text: `All ${laneMoves.forward} forward lane moves today were made by PEOPLE — autonomy moved nothing. Throughput charts will look healthy while the agentic loop contributes zero; read this alongside the stall census before concluding the board is working.`,
      });
    }

    if (digest.needsAttention.openEscalations > 0) {
      info.push({
        severity: 'info',
        code: 'escalations_today',
        text: `${digest.needsAttention.openEscalations} ticket${digest.needsAttention.openEscalations === 1 ? ' is' : 's are'} waiting on a person right now (${digest.needsAttention.escalatedToday} escalated today): ${digest.needsAttention.items.map((i) => i.key ?? `#${i.taskId}`).join(', ') || '—'}.`,
      });
    }
  }
}
