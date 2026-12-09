/**
 * Renderers for the report's FEED blocks — the ones that carry rows: the stall census, the
 * day's throughput digest, the stuck register and the decision feed. Rows are collapsed
 * and windowed, and every elision is announced.
 */
import { capText, collapseRuns, line, windowRows } from '@builderforce/diagnostics-report';
import type { ManagerAction, StallCensusResponse, StallRegister, StallWatchRow } from '../builderforceApi';
import { formatAge } from '../duration';
import type { ManagerDailyDigest } from '../managerDigestClient';
import { share } from './format';
import {
  ACTION_WINDOW_HEAD,
  ACTION_WINDOW_TAIL,
  MAX_CAUSE_WORDINGS,
  STALL_WINDOW_HEAD,
  STALL_WINDOW_TAIL,
} from './model';
import { repeatedActions } from './summaries';

/**
 * The full-coverage census: what is stuck across EVERY ticket, and the platform findings
 * the manager raised from it.
 *
 * Printed BEFORE the stuck register on purpose. The register is the sample; this is the
 * count. Reading them the other way round is exactly how a 313-ticket cohort stayed
 * invisible behind a 44-row register whose top cause read "unknown".
 */
export function formatCensus(census: StallCensusResponse): string[] {
  const out: string[] = [];
  out.push(line('managed (active tickets)', census.managed));
  out.push(line('stalled', share(census.stalled, census.managed)));
  out.push(line('moving', census.moving));
  out.push(line('confirmed by deep triage', census.stalled > 0
    ? `${share(census.deepDiagnosed, census.stalled)} of the stalled set`
    : String(census.deepDiagnosed)));
  out.push(line('computedAt', census.computedAt));
  out.push('');
  out.push('cohorts (every stalled ticket, grouped by cause — largest first):');
  if (census.cohorts.length === 0) out.push('  (none — nothing is stalled)');
  for (const c of census.cohorts) {
    out.push(`  ${c.cause}: ${c.count}  longest-idle=${formatAge(c.maxIdleMs)}  examples=${c.sampleTaskIds.join(', ') || '—'}`);
  }
  out.push('');
  out.push(`platform findings (${census.findings.length} open):`);
  if (census.findings.length === 0) {
    out.push('  (none raised — a cohort must cross the materiality threshold before the');
    out.push('   manager treats it as one defect rather than as ticket work)');
  }
  for (const f of census.findings) {
    out.push(`  - ${f.cause} ×${f.ticketCount}  ticket=${f.createdTaskKey ?? (f.createdTaskId != null ? `#${f.createdTaskId}` : 'NOT CREATED')}`
      + `  source=${f.source}  firstSeen=${f.firstSeenAt}  lastSeen=${f.lastSeenAt}`);
    out.push(`      root cause: ${capText(f.summary, 400)}`);
    out.push(`      remediation: ${capText(f.remediation, 400)}`);
  }
  return out;
}

/**
 * TODAY — what the team and the manager actually produced, with yesterday beside it.
 *
 * The only block in this report that measures MOVEMENT rather than state, and therefore
 * the only one that can tell a big-but-healthy backlog from a stopped one. Yesterday is
 * printed against every headline number for the same reason the surface shows it: a bare
 * zero is unreadable, and the difference between "quiet morning" and "dead loop" is the
 * whole diagnosis.
 *
 * Contributors are printed with their three counts SEPARATE and never summed — a finished
 * ticket, a completed run and a lane move are different units, and a total would be a
 * ranking the data does not support.
 */
export function formatDigest(digest: ManagerDailyDigest): string[] {
  const out: string[] = [];
  const { team, manager, needsAttention } = digest;
  const vs = (d: { today: number; yesterday: number }) =>
    `${d.today}   [yesterday: ${d.yesterday}]`;

  out.push(line('local day', `${digest.dayStart} → ${digest.dayEnd}`));
  out.push(line('computedAt', digest.computedAt));
  out.push('');
  out.push('the team:');
  out.push(line('  tickets finished', vs(team.shipped)));
  out.push(line('  tickets opened', vs(team.opened)));
  out.push(line('  pull requests merged', vs(team.prs.merged)));
  out.push(line('  pull requests opened today', team.prs.opened));
  out.push(line('  agent runs completed', team.runs.completed));
  out.push(line('  agent runs failed', team.runs.failed));
  // WHY they failed, immediately under the count. A bare "failed: 162" proves something
  // is wrong and cannot say what — the same blind spot the pass budget had before it
  // timed its own stages, and one that was diagnosed by guessing twice, wrongly, in a
  // single session. Indented under the count because it is that number's breakdown.
  for (const r of team.runs.failureReasons ?? []) {
    const pct = team.runs.failed > 0 ? ` (${Math.round((r.count / team.runs.failed) * 100)}%)` : '';
    out.push(`    ${r.count}×${pct} ${r.reason} — ${r.label}${r.platform ? ' [platform, not the ticket]' : ''}`);
    // Only `unknown` and the crash classes carry raw text, and for `unknown` it is the
    // entire value of the row: it is what lets the NEXT capture name the class.
    if (r.sample) out.push(`        ${r.sample}`);
  }
  if (team.runs.failuresUnaccounted) {
    out.push(`    ${team.runs.failuresUnaccounted}× (not classified — beyond the 50 most common distinct messages)`);
  }
  out.push(line('  forward lane moves', `${team.laneMoves.forward} (by people: ${team.laneMoves.byHuman} · by agents: ${team.laneMoves.byAgent}${team.laneMoves.bySystem ? ` · unattributed: ${team.laneMoves.bySystem}` : ''})`));
  out.push(line('  backward lane moves (redo)', team.laneMoves.backward));
  out.push('');
  out.push('the manager:');
  out.push(line('  passes completed today', manager.passes));
  out.push(line('  decisions journalled', vs(manager.decisions)));
  if (manager.byType.length === 0) {
    out.push('  by type: (none today)');
  } else {
    out.push(`  by type: ${manager.byType.map((d) => `${d.actionType}=${d.count}`).join(' ')}`);
  }
  out.push('');
  out.push('finished today (newest first, sampled):');
  if (digest.shipped.length === 0) {
    out.push('  (nothing has reached a done lane today)');
  }
  for (const s of digest.shipped) {
    out.push(`  ${s.key}  ${capText(s.title, 80)}  owner=${s.ownerName || `(${s.ownerKind})`}  bv=${s.businessValue ?? '—'}  at=${s.completedAt}`);
  }
  if (team.shipped.today > digest.shipped.length) {
    out.push(`  … ${team.shipped.today - digest.shipped.length} more finished today (the endpoint samples ${digest.shipped.length}; the count above is the total)`);
  }
  out.push('');
  out.push('contributors (counts kept separate — different units of work, never summed):');
  if (team.contributors.length === 0) {
    out.push('  (nobody is credited with movement today. NOTE: agent lane moves carry no');
    out.push('   actor identity in task_status_transitions, so an agent appears here only via');
    out.push('   the runs it completed or the tickets it owned.)');
  }
  for (const c of team.contributors) {
    out.push(`  ${c.name} (${c.kind}): finished=${c.shipped} runs=${c.runs} moves=${c.moves}`);
  }
  out.push('');
  out.push(line('waiting on a person right now', needsAttention.openEscalations));
  out.push(line('escalated today', needsAttention.escalatedToday));
  for (const i of needsAttention.items) {
    out.push(`  ${i.key ?? `#${i.taskId}`}  ${capText(i.title ?? '', 80)}  ${i.reason} since ${i.since ?? '—'}`);
  }
  return out;
}

/** The stuck register: the counts, the causes, then the rows. */
export function formatStalls(stalls: StallRegister, nowMs: number | null): string[] {
  const out: string[] = [];
  out.push(line('working (manager still trying)', stalls.working));
  out.push(line('escalated (handed to a human)', stalls.escalated));
  out.push(line('maxAttempts (remedy ceiling)', stalls.maxAttempts));
  out.push(line('rows', stalls.rows.length));
  out.push('');
  // ── THE DETAIL IS A PROPERTY OF THE CAUSE, NOT OF THE ROW ────────────────────────
  // Triage writes one sentence per cause and stamps it onto every ticket carrying that
  // cause, so a 60-row window spent ~18,000 characters restating ~6 sentences. That is
  // most of what pushed this report past the length its reader could hold, and what got
  // cut for it was the decision feed at the end — the section carrying the answer. Each
  // distinct wording is printed ONCE here; the rows keep the cause column that indexes it.
  const wordingsByCause = new Map<string, Set<string>>();
  for (const r of stalls.rows) {
    if (!r.detail) continue;
    // The leading "Stuck N days" is the row's OWN idle age, already in its `idle=` column
    // — stripping it is what collapses N rows of the same sentence into one. It appears in
    // TWO shapes: "Stuck 27 days: <cause>" and "Stuck 18 days despite being runnable — …",
    // and matching only the first left `never_started` reporting three wordings that
    // differed by nothing but the day count. Anchor on the age, not on the punctuation.
    const wording = r.detail.replace(/^Stuck \d+ (?:days?|hours?|minutes?)\s*:?\s*/i, '').trim();
    if (!wording) continue;
    const seen = wordingsByCause.get(r.cause) ?? new Set<string>();
    seen.add(wording);
    wordingsByCause.set(r.cause, seen);
  }
  out.push('by cause, with the wording triage recorded for it (printed ONCE per distinct');
  out.push('sentence — every row below repeats its cause\'s wording verbatim, so the rows carry');
  out.push('the cause column and nothing else):');
  if (stalls.byCause.length === 0) out.push('  (none)');
  for (const c of stalls.byCause) {
    out.push(`  ${c.cause}: ${c.count}`);
    const wordings = [...(wordingsByCause.get(c.cause) ?? [])];
    for (const w of wordings.slice(0, MAX_CAUSE_WORDINGS)) out.push(`      → ${capText(w, 400)}`);
    if (wordings.length > MAX_CAUSE_WORDINGS) {
      out.push(`      → … ${wordings.length - MAX_CAUSE_WORDINGS} further distinct wording${wordings.length - MAX_CAUSE_WORDINGS === 1 ? '' : 's'} for this cause not shown`);
    }
  }
  out.push('');

  const rendered = stalls.rows.map((r: StallWatchRow, i) =>
    `${String(i + 1).padStart(3, ' ')}. #${r.taskId} ${capText(r.title, 80)}`
    + `  status=${r.status}  cause=${r.cause}  remedy=${r.remedy}`
    + `  attempts=${r.attempts}  idle=${formatAge(r.idleMs)}`
    + `  firstSeen=${r.firstSeenAt}  lastAttempt=${r.lastAttemptAt ?? '—'}`
    + (r.escalatedAt ? `  ESCALATED=${r.escalatedAt}` : ''));
  out.push(...windowRows(rendered, {
    head: STALL_WINDOW_HEAD,
    tail: STALL_WINDOW_TAIL,
    note: (elided) => [
      `     … ${elided} stuck ticket${elided === 1 ? '' : 's'} elided from the MIDDLE of the register. The server`,
      '       orders it escalated-first then longest-idle, so the head keeps everything waiting on a',
      '       human and the most-stuck rows, and the tail keeps the newest stalls. The cause rollup',
      '       above covers every row; for the untrimmed list re-fetch GET /api/manager/<id>/stalls',
      '       (itself capped at 200 rows server-side).',
    ],
  }));
  // A row count with no clock reference reads as "now"; say when it was captured.
  if (nowMs == null) out.push('     (ages computed against an unparseable capturedAt — treat idle values as unknown)');
  return out;
}

/** The decision feed: the rollup that names a loop, then the collapsed rows. */
export function formatActivity(actions: readonly ManagerAction[]): string[] {
  if (actions.length === 0) return ['(no decisions recorded — the manager has journaled nothing for this project)'];
  const out: string[] = [];

  const byType = new Map<string, number>();
  for (const a of actions) byType.set(a.actionType, (byType.get(a.actionType) ?? 0) + 1);
  out.push(`by type: ${[...byType.entries()].sort((a, b) => b[1] - a[1]).map(([k, n]) => `${k}=${n}`).join(' ')}`);

  const repeats = repeatedActions(actions).filter((r) => r.count > 1).slice(0, 10);
  if (repeats.length > 0) {
    out.push('');
    out.push('repeated decisions (the same decision re-taken — a loop, not progress):');
    for (const r of repeats) {
      out.push(`  ${r.count}× ${r.actionType}: ${capText(r.summary, 200)}`);
      out.push(`     first: ${r.firstAt}   last: ${r.lastAt}   tickets: ${r.tickets.slice(0, 5).join(', ') || '(none)'}`);
    }
  }
  out.push('');

  // Collapse strictly-consecutive identical decisions before windowing, same as the
  // lifecycle chain of custody: 30 identical rows are one fact, not thirty.
  const collapsed = collapseRuns(
    actions,
    (a) => `${a.actionType}|${a.taskId}|${a.summary}|${a.detail}`,
    (a) => a.createdAt,
  );
  const rendered = collapsed.map((row, i) => {
    const a = row.item;
    // "back to", not "through": this feed arrives NEWEST-first, so the collapsed run
    // extends backwards in time from the row's own stamp.
    const head = `${String(i + 1).padStart(3, ' ')}. ${a.createdAt}  ${a.actionType}`
      + `  ticket=${a.ticketKey ?? (a.taskId != null ? `#${a.taskId}` : '—')}`
      + (row.repeats > 1 ? `  ×${row.repeats} (back to ${row.lastStamp})` : '');
    const body = [`     ${capText(a.summary)}`];
    if (a.detail) body.push(`     detail: ${capText(a.detail)}`);
    return [head, ...body].join('\n');
  });
  out.push(...windowRows(rendered, {
    head: ACTION_WINDOW_HEAD,
    tail: ACTION_WINDOW_TAIL,
    note: (elided) => [
      `     … ${elided} decision row${elided === 1 ? '' : 's'} elided from the MIDDLE of the feed (the head and`,
      '       the most recent are both kept). Repeats are summarised above; for more history',
      '       re-fetch GET /api/manager/<id>/activity?limit=200.',
    ],
  }));
  return out;
}
