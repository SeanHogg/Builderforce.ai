/**
 * Findings about whether the manager is ON and its passes are WORKING: blocks 1-4 of the
 * findings (policy/autonomy gate, the scheduled sweep, pass outcomes, capability effect).
 */
import { formatAge } from '../duration';
import { CAPABILITIES } from './findingTables';
import type { FindingsContext } from './findingsContext';
import { ageMs, share, stampWithAge, tri } from './format';
import {
  MANAGER_CRON_PERIOD_MS,
  STALE_LAST_RUN_MS,
  STALE_RUN_TASK_MS,
  classifyPass,
  passCountersFrom,
} from './model';

export function passFindings(ctx: FindingsContext): void {
  const { input, nowMs, passRecords, workspaceTier } = ctx;
  const { critical, warning } = ctx.out;
  const { overview } = input;
  const { policy, config, stats, autonomy, runTasks } = overview;

  // ── 1. Is it on at all, and is the machinery that runs it allowed to run? ──
  // `managed` FIRST, and separately from `enabled`: a project with no manager config row
  // of its own folds to the hardcoded `enabled: true` default, so an unconfigured project
  // reports an active policy while the sweep never selects it. Reading `enabled` alone
  // here would state health that was never verified — the failure this whole block exists
  // to prevent. The server sends `managed` from the one shared predicate.
  if (overview.managed === false) {
    critical.push({
      severity: 'critical',
      code: 'manager_not_configured',
      text: `No manager has been configured for this project, so NOTHING below runs — the scheduled sweep selects only projects with their own manager settings, and "Run manager now" returns skipped=unconfigured. The policy table may still read "enabled": that is the built-in default a project with no settings of its own folds to, not a manager that is running. Turn one on from the Manager tab's settings to start passes.`,
    });
  }
  if (!policy.enabled) {
    critical.push({
      severity: 'critical',
      code: 'manager_disabled',
      text: `Managing is DISABLED for this project (effective policy). Nothing runs — cron passes skip it and "Run manager now" returns started=false. Project tier says ${tri(config?.enabled)}, workspace tier says ${tri(workspaceTier('enabled'))}.`,
    });
  }
  if (autonomy.tokenBlocked) {
    critical.push({
      severity: 'critical',
      code: 'autonomy_token_blocked',
      text: `Autonomy is PAUSED for this tenant: token budget ${autonomy.reason ?? 'exhausted'} on the ${autonomy.effectivePlan ?? 'unknown'} plan. The cron manager sweep AND the autonomous executor both skip a capped tenant, so ranking, assignment, dispatch and project model learning all freeze. Only a manual "Run manager now" (which does not token-gate) still works.`,
    });
  }

  // ── 2. Is the scheduled sweep still reaching this project? ──
  const lastRunAge = ageMs(stats.lastRunAt, nowMs);
  if (!stats.lastRunAt) {
    critical.push({
      severity: 'critical',
      code: 'never_run',
      text: 'The manager has NEVER completed a pass for this project (lastRunAt is null), so nothing in the backlog has ever been scored, ranked or assigned by it.',
    });
  } else if (lastRunAge != null && lastRunAge > STALE_LAST_RUN_MS && policy.enabled && !autonomy.tokenBlocked) {
    critical.push({
      severity: 'critical',
      code: 'last_run_stale',
      text: `The last completed pass was ${formatAge(lastRunAge)} ago, but the scheduled sweep is expected roughly every ${formatAge(MANAGER_CRON_PERIOD_MS)} and nothing is blocking it (managing is enabled, tokens are available). Either the cron is not reaching this project or every pass is dying before it stamps lastRunAt — see the pass table below.`,
    });
  }

  // ── 3. Are the passes themselves completing? ──
  const passes = runTasks.map((t) => ({
    task: t,
    outcome: classifyPass(t, nowMs),
    counters: passCountersFrom(passRecords.get(t.id)),
  }));
  const died = passes.filter((p) => p.outcome === 'died');
  const endedEarly = passes.filter((p) => p.outcome === 'ended_early');
  if (died.length > 0) {
    const oldest = died[died.length - 1];
    const age = ageMs(oldest.task.createdAt, nowMs);
    critical.push({
      severity: 'critical',
      code: 'pass_never_completed',
      text: `${died.length} management pass card${died.length === 1 ? ' is' : 's are'} still "in progress" past the ${formatAge(STALE_RUN_TASK_MS)} reap threshold — the oldest (${oldest.task.key}) has been open ${age == null ? 'an unknown time' : formatAge(age)}. A pass cannot legitimately run that long: the Worker was evicted mid-pass and never ran the block that closes the card, so the work of that pass was NOT finished.`,
    });
  }
  // A pass that COMPLETED but shed stages. Distinct from `died`/`ended_early`: this pass
  // finished honestly and said what it could not reach, which is the outcome the pass
  // budget was added to produce. Worth a warning, never a critical — the deferred work is
  // picked up on the next 5-minute pass.
  const truncated = passes.filter((p) => (p.counters?.deferred?.length ?? 0) > 0);
  if (truncated.length > 0) {
    const stages = [...new Set(truncated.flatMap((p) => p.counters?.deferred ?? []))];
    warning.push({
      severity: 'warning',
      code: 'passes_truncated',
      // "Bound the PR work or split the pass" was advice for a starvation the platform now
      // handles: a pass that sheds a stage hands the NEXT pass to it (`passRotation.ts`),
      // so a stage waits one tick rather than indefinitely. The deferral is only worth
      // acting on when a stage is shed on nearly EVERY pass, which the rotation cannot
      // happen under — that would mean the cursor is not surviving between passes.
      text: `${truncated.length} of the last ${passes.length} passes ran out of their wall-clock budget and deferred ${stages.join(', ')} to the next pass. A shed stage is handed the following pass, so this is self-correcting and the deferred work waits one tick, not indefinitely. It is only a real problem if the SAME stage is deferred on nearly every pass — that would mean the rotation cursor is not surviving between passes, and the stage behind it is being starved rather than paced.`,
    });
  }
  // ONLY A MANUAL RUN FILES A PASS CARD. `runManagerSweep` — the 5-minute cron path —
  // calls `runManagerForProject` with no `runTaskId`, deliberately: a card per pass would
  // be 288 board tickets per project per day. It DOES reap open cards at stage 0, so every
  // manual card is eventually closed by a scheduled pass that filed nothing of its own.
  //
  // The table therefore describes manual runs only, and a FRESH `lastRunAt` is the proof
  // that scheduled passes are running fine. Reading a reaped manual card as "the pass died"
  // reported 6-of-8 passes ending early on a project whose cron had run 2 minutes earlier —
  // a critical finding aimed at a healthy mechanism, which is the most expensive kind of
  // false positive a diagnostic can emit.
  const cronIsLive = lastRunAge != null && lastRunAge <= STALE_LAST_RUN_MS;
  if (endedEarly.length > 0) {
    const ratio = passes.length > 0 ? Math.round((endedEarly.length / passes.length) * 100) : 0;
    // Half the recent passes dying is not a flaky run, it is the normal path — UNLESS the
    // scheduled sweep is demonstrably alive, in which case these are stale manual cards.
    const severe = !cronIsLive && endedEarly.length >= passes.length / 2;
    (severe ? critical : warning).push({
      severity: severe ? 'critical' : 'warning',
      code: 'passes_ending_early',
      text: cronIsLive
        ? `${endedEarly.length} of the last ${passes.length} pass cards (${ratio}%) were closed by a newer pass without reporting completion — but the scheduled sweep last ran ${formatAge(lastRunAge)} ago, so it is running. Only a MANUAL "Run manager now" files a pass card; the 5-minute cron pass files none (a card per pass would be ~288 board tickets per project per day) and reaps whatever card it finds open. These are stale manual cards being tidied up, not passes dying. Judge scheduled-pass health from lastRunAt and the decision feed, not from this table.`
        : `${endedEarly.length} of the last ${passes.length} passes (${ratio}%) ended early or were closed by a newer pass without reporting completion. A pass that is reaped did not finish its backlog, so its scoring/assignment/dispatch work never happened — repeatedly, this alone is enough to leave the backlog ungroomed.`,
    });
  }

  // ── 4. Do the passes that DO complete change anything? ──
  // Same caveat as block 3, and it bites harder here: the newest COMPLETED card can be a
  // manual run from weeks ago, and its counters describe the backlog as it was THEN.
  // Measured on project 11: `scored 0 · assigned 0` from a card dated 2026-07-13 was
  // reported as two critical "the pass is finishing and reporting success without changing
  // the backlog" findings on 2026-07-27 — a verdict on 14-day-old evidence.
  const lastCompleted = passes.find((p) => p.outcome === 'completed')?.task ?? null;
  const lastCompletedAge = ageMs(lastCompleted?.completedAt ?? lastCompleted?.createdAt, nowMs);
  const countersAreStale = lastCompletedAge != null && lastCompletedAge > STALE_LAST_RUN_MS;
  const counters = passCountersFrom(lastCompleted ? passRecords.get(lastCompleted.id) : null);
  for (const cap of CAPABILITIES) {
    const deficit = stats[cap.deficit];
    if (deficit <= 0) continue;
    if (!policy[cap.key]) {
      warning.push({
        severity: 'warning',
        code: `policy_off_${cap.key}`,
        text: `${share(deficit, stats.total)} open tickets are ${cap.deficitLabel} and ${cap.label} is OFF in the effective policy (project tier: ${tri(config?.[cap.key])} · workspace tier: ${tri(workspaceTier(cap.key))}). The manager will never clear these — this is configuration, not a fault.`,
      });
      continue;
    }
    const reported = cap.counter ? counters?.[cap.counter] : undefined;
    if (reported !== 0 || !lastCompleted) continue;
    const stamp = stampWithAge(lastCompleted.completedAt ?? lastCompleted.createdAt, nowMs);
    if (countersAreStale) {
      // Say what is unknown rather than assert what is not evidenced. A stale card cannot
      // convict a capability — but a deficit this size with no recent completed pass to
      // read is still worth surfacing, because it means nobody can tell either way.
      warning.push({
        severity: 'warning',
        code: `unverified_${cap.key}`,
        text: `${cap.label} is ENABLED and ${share(deficit, stats.total)} open tickets are still ${cap.deficitLabel}, but the newest COMPLETED pass card (${lastCompleted.key}, ${stamp}) is too old to judge it by — its ${cap.counter} 0 describes the backlog as it was then. Scheduled passes file no card, so this cannot be confirmed from the pass table: check the decision feed for recent ${cap.counter} activity instead.`,
      });
      continue;
    }
    critical.push({
      severity: 'critical',
      code: `ineffective_${cap.key}`,
      text: `${cap.label} is ENABLED, but the last COMPLETED pass (${lastCompleted.key}, ${stamp}) reported ${cap.counter} 0 while ${share(deficit, stats.total)} open tickets are still ${cap.deficitLabel}. The pass is finishing and reporting success without changing the backlog.`,
    });
  }
}
