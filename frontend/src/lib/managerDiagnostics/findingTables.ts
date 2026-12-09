/**
 * The tables and thresholds the manager findings read: the capabilities with the deficit
 * each should clear, the remedies that start runs, and the two bars (never-attempted age,
 * cohort concentration) that turn a count into a finding.
 */
import type { PassCounters } from './model';

/**
 * The four autonomy capabilities, each paired with the backlog deficit it is supposed to
 * clear and the counter a pass reports for it.
 *
 * ONE table drives both findings a capability can produce — "it is switched off" and "it
 * is switched on and doing nothing" — so a fifth capability cannot be added to the policy
 * and silently skipped here.
 */
export const CAPABILITIES: ReadonlyArray<{
  key: 'autoBusinessValue' | 'autoPrioritize' | 'autoAssign' | 'autoSchedule';
  label: string;
  /** Which stat counts the work this capability exists to clear. */
  deficit: 'unscored' | 'unranked' | 'unowned' | 'undated';
  deficitLabel: string;
  /** The pass counter for it, or null when the summary line does not report one. */
  counter: keyof PassCounters | null;
}> = [
  { key: 'autoBusinessValue', label: 'business-value scoring', deficit: 'unscored', deficitLabel: 'unscored', counter: 'scored' },
  { key: 'autoPrioritize', label: 'ranking', deficit: 'unranked', deficitLabel: 'unranked', counter: 'ranked' },
  { key: 'autoAssign', label: 'auto-assignment', deficit: 'unowned', deficitLabel: 'unowned', counter: 'assigned' },
  { key: 'autoSchedule', label: 'auto-scheduling', deficit: 'undated', deficitLabel: 'undated', counter: null },
];

/**
 * Remedies whose whole effect is to START a run. Mirrors the api's
 * `DISPATCHING_REMEDIES` — a stuck row carrying one of these at attempts=0 has never
 * actually had anything tried on it, which reads identically to "the manager is on it"
 * unless the report says otherwise.
 */
export const RUN_STARTING_REMEDIES: ReadonlySet<string> = new Set([
  'dispatch', 'reset_breaker', 'drive_signoff', 'resolve_conflict',
]);

/**
 * How long THE REGISTER may watch a row at attempts=0 before "the manager is still
 * trying" stops being a credible reading of it. Three days is well past the 24h stall
 * threshold AND past any plausible per-pass cap backlog, so a row re-observed across that
 * span without one attempt has been passed over, not queued.
 *
 * ── MEASURED FROM THE ROW, NOT THE TICKET ────────────────────────────────────────
 * This used to compare the TICKET's `idleMs`, which is a different quantity and produced
 * a false CRITICAL on every newly-discovered row. Measured on project 11,
 * 2026-07-28T02:56: six rows reported as "every pass has skipped them", all six with
 * `firstSeen` inside the previous five minutes and `lastAttempt=—`. The manager had had
 * at most one pass to act on them; the tickets happened to have been idle 16 days before
 * anyone looked. The finding's own comment already named the trap — "on the surface it is
 * indistinguishable from a ticket the manager picked up this minute" — and then measured
 * the one number that cannot tell them apart.
 *
 * `lastSeenAt - firstSeenAt` is how long the register has been re-observing the row while
 * doing nothing about it, which is exactly what the finding claims.
 */
export const NEVER_ATTEMPTED_AFTER_MS = 3 * 86_400_000;

/** How long the register has watched this row — 0 for one seen only once. */
export function watchedMs(row: { firstSeenAt: string; lastSeenAt: string }): number {
  const first = Date.parse(row.firstSeenAt);
  const last = Date.parse(row.lastSeenAt);
  if (!Number.isFinite(first) || !Number.isFinite(last)) return 0;
  return Math.max(0, last - first);
}

/**
 * What share of the stalled set ONE cause must hold before the report calls it a
 * concentrated defect rather than a distribution.
 *
 * A quarter, deliberately NOT a majority. The measured case is 313 of 755 tickets (41%)
 * sharing `unassigned` — plainly one defect, and a 50% bar would have stayed silent on
 * exactly the finding this block exists to surface. The bar that matters is not "most of
 * the stalls" but "far more than per-ticket remediation can ever work through", and at a
 * quarter of a stalled backlog that is already true by orders of magnitude.
 */
export const CONCENTRATED_COHORT_SHARE = 0.25;
