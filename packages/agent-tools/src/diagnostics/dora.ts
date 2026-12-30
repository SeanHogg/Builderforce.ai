import { type CalculatorTool, type ToolResult } from './toolTypes.js';
const TIER_NAME = ['Low', 'Low', 'Medium', 'High', 'Elite'];
/**
 * A 1–5 tier as the industry names it, and a whole-dollar amount.
 *
 * Exported because the DATA-DRIVEN half of a tool must label its score exactly as
 * the self-assessment half does — a board showing "Elite" from real deployments
 * beside "High" from the same numbers typed in would be the tool disagreeing with
 * itself. `toolDataProviders` imports both rather than restating them.
 */
export const tierName = (t: number): string => TIER_NAME[Math.max(1, Math.min(5, Math.round(t))) - 1]!;

// ─────────────────────────────────────────────────────────────────────────────
// DORA Quick-Check (calculator)
// ─────────────────────────────────────────────────────────────────────────────

/**
 * DORA copy shared by BOTH of this tool's modes.
 *
 * The estimate mode reads these English strings directly; the telemetry mode
 * reads the SAME slugs through `toolMessages.toolCopy`, so a workspace looking at
 * "Elite" from real deployments and "Elite" from the same numbers typed in is
 * looking at one sentence, translated once. The provider used to carry its own
 * copy of the four remediations, which is exactly how the two modes come to
 * disagree about what to do about a low change-failure rate.
 */
const DORA_COPY = {
  'tier.1': 'Low',
  'tier.2': 'Low',
  'tier.3': 'Medium',
  'tier.4': 'High',
  'tier.5': 'Elite',
  headline: '{tier} performer',
  'rec.frequency.title': 'Deploy more often',
  'rec.frequency.detail': 'Shrink batch sizes and automate the release pipeline so deploys are routine, not events. Aim for at least weekly, then daily.',
  'rec.leadTime.title': 'Cut lead time',
  'rec.leadTime.detail': 'Reduce hand-offs and manual gates between commit and production. Trunk-based development and CI on every change are the biggest levers.',
  'rec.changeFailure.title': 'Lower change-failure rate',
  'rec.changeFailure.detail': 'Add automated tests and progressive delivery (canary / feature flags) so risky changes are caught or contained before full rollout.',
  'rec.restore.title': 'Restore faster',
  'rec.restore.detail': 'Invest in alerting, one-click rollback, and runbooks so a failed change is reverted in minutes, not hours.',
  'rec.sustain.title': 'Sustain elite performance',
  'rec.sustain.detail': 'Keep the four keys under continuous review and protect them as you scale — elite teams optimize, they do not coast.',
  // ── telemetry mode only; emitted by `toolDataProviders.ts` ────────────────
  'metric.frequency': 'Deployment frequency',
  'metric.leadTime': 'Lead time for changes',
  'metric.changeFailure': 'Change-failure rate',
  'metric.restore': 'Time to restore',
  'value.perWeek': '{n}/week',
  'value.hours': '{n}h',
  'value.percent': '{n}%',
  'empty.deployments': 'No deployments recorded',
  'empty.tickets': 'No completed tickets in window',
  'empty.restores': 'No restored failures in window',
  window: 'Window',
  'window.days': '{days} days',
  'telemetry.headline': 'Not enough delivery telemetry yet',
  'telemetry.summary': 'No deployments or completed tickets in the last {days} days. Record deployments (or complete some tickets) and check back, or use the estimate mode.',
  'telemetry.title': 'Start recording deployments',
  'telemetry.detail': 'Deployment events are what turn the four keys from a self-assessment into a measurement. Wire your release pipeline to the deployments API, or let the cloud agent record them as it ships.',
  'scored.summary.one': 'Scored from your real delivery data over the last {days} days — {n} deployment.',
  'scored.summary.other': 'Scored from your real delivery data over the last {days} days — {n} deployments.',
  'scored.partial.one': 'Scored from your real delivery data over the last {days} days — {n} deployment, {unmeasured} of the four keys not yet measurable.',
  'scored.partial.other': 'Scored from your real delivery data over the last {days} days — {n} deployments, {unmeasured} of the four keys not yet measurable.',
  'estimate.summary': 'Your overall DORA performance tier across the four keys.',
} as const;

export const doraQuickCheck: CalculatorTool = {
  id: 'dora-quickcheck',
  name: 'DORA Quick-Check',
  tagline: 'Rate your delivery on the DORA four keys in 30 seconds.',
  icon: '🚀',
  category: 'delivery',
  kind: 'calculator',
  about:
    'The four DORA metrics — deployment frequency, lead time for changes, change-failure rate, and time to restore — are the industry-standard measure of software delivery performance. Enter rough numbers to see your performance tier and what to improve first. Sign in to score this automatically from your real deployment data.',
  copy: DORA_COPY,
  inputs: [
    { id: 'deploysPerWeek', label: 'Deployments to production per week', type: 'number', min: 0, step: 0.5, default: 2 },
    { id: 'leadTimeHours', label: 'Lead time for a change (commit → production)', type: 'number', unit: 'hours', min: 0, step: 1, default: 48 },
    { id: 'changeFailurePct', label: 'Change-failure rate', type: 'number', unit: '%', min: 0, max: 100, step: 1, default: 15 },
    { id: 'mttrHours', label: 'Time to restore service after a failed change', type: 'number', unit: 'hours', min: 0, step: 1, default: 8 },
  ],
  compute: (v): ToolResult => {
    const freqTier = v.deploysPerWeek! >= 7 ? 5 : v.deploysPerWeek! >= 1 ? 4 : v.deploysPerWeek! >= 0.25 ? 3 : 2;
    const leadTier = v.leadTimeHours! <= 24 ? 5 : v.leadTimeHours! <= 168 ? 4 : v.leadTimeHours! <= 730 ? 3 : 2;
    const cfrTier = v.changeFailurePct! <= 5 ? 5 : v.changeFailurePct! <= 15 ? 4 : v.changeFailurePct! <= 30 ? 3 : 2;
    const mttrTier = v.mttrHours! <= 1 ? 5 : v.mttrHours! <= 24 ? 4 : v.mttrHours! <= 168 ? 3 : 2;
    const overall = Math.round((freqTier + leadTier + cfrTier + mttrTier) / 4);

    // The estimate mode reads the SHARED copy map; the telemetry mode reads the
    // same slugs translated. One sentence, so the two modes cannot advise
    // differently about the same low tier.
    const rec = (key: 'frequency' | 'leadTime' | 'changeFailure' | 'restore' | 'sustain') =>
      ({ title: DORA_COPY[`rec.${key}.title`], detail: DORA_COPY[`rec.${key}.detail`] });
    const recs: ToolResult['recommendations'] = [];
    if (freqTier < 4) recs.push(rec('frequency'));
    if (leadTier < 4) recs.push(rec('leadTime'));
    if (cfrTier < 4) recs.push(rec('changeFailure'));
    if (mttrTier < 4) recs.push(rec('restore'));
    if (recs.length === 0) recs.push(rec('sustain'));

    return {
      headline: DORA_COPY.headline.replace('{tier}', tierName(overall)),
      summary: DORA_COPY['estimate.summary'],
      score: overall,
      scoreLabel: tierName(overall),
      metrics: [
        { label: DORA_COPY['metric.frequency'], value: `${v.deploysPerWeek}/week`, hint: tierName(freqTier), tier: freqTier },
        { label: DORA_COPY['metric.leadTime'], value: `${v.leadTimeHours}h`, hint: tierName(leadTier), tier: leadTier },
        { label: DORA_COPY['metric.changeFailure'], value: `${v.changeFailurePct}%`, hint: tierName(cfrTier), tier: cfrTier },
        { label: DORA_COPY['metric.restore'], value: `${v.mttrHours}h`, hint: tierName(mttrTier), tier: mttrTier },
      ],
      recommendations: recs,
    };
  },
};
