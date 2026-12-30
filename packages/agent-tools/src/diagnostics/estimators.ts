import { type CalculatorTool, type ToolResult } from './toolTypes.js';
import { perMillionToPerToken, planningPerMillion, type PlanningClass } from '@builderforce/model-catalog';
import { money } from './toolFormat.js';
// ─────────────────────────────────────────────────────────────────────────────
// AI Cost / FinOps Estimator (calculator)
// ─────────────────────────────────────────────────────────────────────────────

/** The estimator's model-tier slider (0..2) → the class of work it prices; the $/1M comes from the catalog. */
const TIER_CLASSES: readonly PlanningClass[] = ['frontier', 'mid', 'budget'];

/** Blended $/1M tokens for a model-tier slider value, read from `@builderforce/model-catalog`. */
export function aiCostEstimatorPricePerMTok(modelTier: number): number {
  return planningPerMillion(TIER_CLASSES[Math.max(0, Math.min(2, Math.round(modelTier)))]!);
}

/**
 * The telemetry mode's copy — read by `toolDataProviders.ts`, declared here.
 *
 * It lives on the TOOL rather than beside the provider so there is exactly one
 * place the completeness test looks for a translatable string: `toolMessageEntries`
 * walks `tool.copy`, and a data mode whose prose lived somewhere else would be the
 * one corner of the catalog nothing checks.
 */
const AI_COST_COPY = {
  'empty.headline': 'No attributed spend yet',
  'empty.summary': 'No agent LLM calls recorded in the last {days} days. Run some agent work and check back, or use the estimate mode.',
  'empty.summaryProject': 'No agent LLM calls recorded in the last {days} days for this project. Run some agent work and check back, or use the estimate mode.',
  'empty.title': 'Attribute and budget',
  'empty.detail': 'Every agent run stamps its tokens with a task and project, so cost rolls up ticket → project → account the moment work starts flowing. Set a budget with overspend alerts once it does.',
  window: 'Window',
  'window.days': '{days} days',
  headline: '{amount} / month',
  summary: 'Real attributed agent spend over the last {days} days, projected to a month. Cost is stamped per call at the resolved model’s price, including cache tiers.',
  'metric.spend': 'Spend in window',
  'metric.projected': 'Projected monthly cost',
  'metric.tokens': 'Tokens',
  'metric.cache': 'Prompt tokens served from cache',
  'metric.calls': 'Agent LLM calls',
  'metric.attributed': 'Tickets carrying spend',
  'metric.perTicket': 'Cost per delivered ticket',
  'metric.byo': 'Calls on your own credential',
  'value.millions': '{n}M',
  'value.percent': '{n}%',
  'value.byo': '{n} (billed at $0)',
  'rec.cache.title': 'Raise your cache hit rate',
  'rec.cache.detail': 'Only {pct}% of your prompt tokens are being served from cache. Prompt caching reuses the stable prefix of a conversation at roughly a tenth of the input rate — pushing this toward 40–60% cuts spend with no quality loss.',
  'rec.attribute.title': 'Attribute spend to tickets',
  'rec.attribute.detail': 'None of this spend carries a task id, so it can be totalled but not explained. Cost is stamped from the run’s task — dispatching work from a ticket rather than an ad-hoc prompt is what makes cost-per-outcome answerable.',
  'rec.outcome.title': 'Track cost per outcome, not per token',
  'rec.outcome.detail.one': 'You spent {amount} to deliver {n} ticket. Watch this ratio rather than the token count — the cheapest model that fails twice is more expensive than the right one.',
  'rec.outcome.detail.other': 'You spent {amount} to deliver {n} tickets. Watch this ratio rather than the token count — the cheapest model that fails twice is more expensive than the right one.',
  'rec.byo.title': 'BYO traffic is excluded from cost',
  'rec.byo.detail': '{byo} of {calls} calls ran on your own provider credential, so they cost the platform nothing and are recorded at zero. Rank those by tokens rather than by spend when comparing model usage.',
  'rec.measured.title': 'Spend is measured and attributed',
  'rec.measured.detail': 'Set a budget with overspend alerts so cost stays managed rather than discovered on the invoice.',
} as const;

export const aiCostEstimator: CalculatorTool = {
  id: 'ai-cost-estimator',
  name: 'AI Cost Estimator',
  tagline: 'Project your monthly agentic-AI spend — and what caching saves.',
  icon: '💰',
  category: 'finops',
  kind: 'calculator',
  about:
    'Estimate what an AI agent workforce costs per month based on team size, task volume, token usage, and model tier — and see how much a semantic cache saves. Sign in to replace the estimate with your real, attributed spend (cost per task, per project, per merged PR).',
  copy: AI_COST_COPY,
  inputs: [
    { id: 'developers', label: 'People using agents', type: 'number', min: 1, step: 1, default: 10 },
    { id: 'tasksPerWeek', label: 'AI tasks per person per week', type: 'number', min: 0, step: 1, default: 10 },
    { id: 'avgTokensPerTask', label: 'Avg tokens per task (in + out)', type: 'number', unit: 'tokens', min: 0, step: 1000, default: 40000 },
    { id: 'modelTier', label: 'Model tier', type: 'select', default: 0, options: [
      { value: 0, label: 'Frontier (e.g. Opus / GPT-class)' },
      { value: 1, label: 'Mid (e.g. Sonnet / mid-tier)' },
      { value: 2, label: 'Budget / local' },
    ] },
    { id: 'cacheHitPct', label: 'Expected semantic-cache hit rate', type: 'number', unit: '%', min: 0, max: 95, step: 5, default: 30 },
  ],
  compute: (v): ToolResult => {
    const price = aiCostEstimatorPricePerMTok(v.modelTier!);
    const tasksPerMonth = v.developers! * v.tasksPerWeek! * 4.33;
    const grossTokens = tasksPerMonth * v.avgTokensPerTask!;
    const cacheHit = Math.max(0, Math.min(95, v.cacheHitPct!)) / 100;
    const effectiveTokens = grossTokens * (1 - cacheHit);
    const grossCost = grossTokens * perMillionToPerToken(price);
    const netCost = effectiveTokens * perMillionToPerToken(price);
    const savings = grossCost - netCost;
    const costPerTask = tasksPerMonth > 0 ? netCost / tasksPerMonth : 0;

    const recs: ToolResult['recommendations'] = [];
    if (cacheHit < 0.4) recs.push({ title: 'Raise your cache hit rate', detail: 'A cross-surface semantic cache reuses prior answers for paraphrased prompts. Pushing the hit rate toward 40–60% directly cuts spend with no quality loss.' });
    if (v.modelTier === 0) recs.push({ title: 'Route routine work to cheaper models', detail: 'Reserve frontier models for hard tasks and route routine work to mid/budget tiers. Learned routing picks the cheapest model that still ships.' });
    recs.push({ title: 'Attribute and budget', detail: 'Attribute every token to a task, project, and initiative, then set a budget with overspend alerts so cost is managed, not discovered on the invoice.' });
    recs.push({ title: 'Track cost per outcome', detail: 'Measure cost per merged pull request, not just per token — the cheapest model that fails twice is more expensive than the right one.' });

    return {
      headline: `${money(netCost)} / month`,
      summary: `Estimated agentic-AI spend for ${Math.round(tasksPerMonth).toLocaleString('en-US')} tasks/month at the ${['frontier', 'mid', 'budget'][Math.round(v.modelTier!)]} tier.`,
      metrics: [
        { label: 'Tasks per month', value: Math.round(tasksPerMonth).toLocaleString('en-US') },
        { label: 'Tokens per month', value: `${(grossTokens / 1_000_000).toFixed(1)}M` },
        { label: 'Estimated monthly cost', value: money(netCost) },
        { label: 'Saved by caching', value: `${money(savings)} (${Math.round(cacheHit * 100)}%)` },
        { label: 'Cost per task', value: `$${costPerTask.toFixed(2)}` },
      ],
      recommendations: recs,
    };
  },
};

// ─────────────────────────────────────────────────────────────────────────────
// Tech-Debt Cost Estimator (calculator)
// ─────────────────────────────────────────────────────────────────────────────

export const techDebtEstimator: CalculatorTool = {
  id: 'tech-debt-estimator',
  name: 'Tech-Debt Cost Estimator',
  tagline: 'Put a dollar figure on the drag from technical debt.',
  icon: '🧱',
  category: 'delivery',
  kind: 'calculator',
  about:
    'Estimate what technical debt actually costs you per year: the engineering capacity lost to working around debt and to rework. Turning debt into a number is the first step to getting time budgeted to pay it down.',
  inputs: [
    { id: 'teamSize', label: 'Engineers on the team', type: 'number', min: 1, step: 1, default: 8 },
    { id: 'costPerDev', label: 'Fully-loaded cost per engineer / year', type: 'number', unit: '$', min: 0, step: 5000, default: 150000 },
    { id: 'debtTimePct', label: 'Share of time spent working around debt', type: 'number', unit: '%', min: 0, max: 90, step: 5, default: 25 },
    { id: 'reworkPct', label: 'Share of time on avoidable rework / bug-fixing', type: 'number', unit: '%', min: 0, max: 90, step: 5, default: 15 },
  ],
  compute: (v): ToolResult => {
    const payroll = v.teamSize! * v.costPerDev!;
    const debtPct = Math.min(90, Math.max(0, v.debtTimePct!)) / 100;
    const reworkPct = Math.min(90, Math.max(0, v.reworkPct!)) / 100;
    const debtCost = payroll * debtPct;
    const reworkCost = payroll * reworkPct;
    const total = debtCost + reworkCost;
    const fteEquivalent = v.costPerDev! > 0 ? total / v.costPerDev! : 0;
    const capacityPct = Math.round((debtPct + reworkPct) * 100);

    const recs: ToolResult['recommendations'] = [];
    if (capacityPct >= 40) recs.push({ title: 'Debt is a top-line problem', detail: `You’re losing roughly ${fteEquivalent.toFixed(1)} engineers’ worth of capacity a year. Budget a standing share of every sprint to paydown and protect it like a feature.` });
    else if (capacityPct >= 20) recs.push({ title: 'Budget explicit paydown', detail: 'Allocate a fixed slice of each iteration to debt reduction and track whether the drag goes down.' });
    else recs.push({ title: 'Keep debt in check', detail: 'Maintain the discipline that’s keeping debt low — definition-of-done, tests, and refactoring as you go.' });
    recs.push({ title: 'Make it visible', detail: 'Track cycle time and rework as metrics so the cost of debt is measured, not argued, and paydown can be justified by data.' });

    return {
      headline: `${money(total)} / year`,
      summary: `Estimated engineering capacity lost to technical debt and rework — about ${fteEquivalent.toFixed(1)} full-time engineers.`,
      metrics: [
        { label: 'Annual team cost', value: money(payroll) },
        { label: 'Lost to working around debt', value: money(debtCost) },
        { label: 'Lost to avoidable rework', value: money(reworkCost) },
        { label: 'Capacity lost', value: `${capacityPct}%` },
        { label: 'Equivalent engineers', value: fteEquivalent.toFixed(1) },
      ],
      recommendations: recs,
    };
  },
};

// ─────────────────────────────────────────────────────────────────────────────
// Build vs Buy vs Agent (calculator)
// ─────────────────────────────────────────────────────────────────────────────

export const buildBuyAgent: CalculatorTool = {
  id: 'build-buy-agent',
  name: 'Build vs Buy vs Agent',
  tagline: 'Compare the 3-year cost of building, buying, or running an agent.',
  icon: '⚖️',
  category: 'finops',
  kind: 'calculator',
  about:
    'A quick 3-year total-cost-of-ownership comparison for a capability you need: build it yourself, buy a SaaS product, or run an AI agent. Estimates are directional — they surface the order of magnitude and the break-even, not a precise quote.',
  inputs: [
    { id: 'devMonths', label: 'Engineer-months to build it', type: 'number', unit: 'mo', min: 0, step: 1, default: 6 },
    { id: 'devMonthlyCost', label: 'Fully-loaded cost per engineer-month', type: 'number', unit: '$', min: 0, step: 1000, default: 13000 },
    { id: 'maintPctPerYear', label: 'Annual maintenance (% of build cost)', type: 'number', unit: '%', min: 0, max: 100, step: 5, default: 20 },
    { id: 'buyAnnualLicense', label: 'Buy: annual license / subscription', type: 'number', unit: '$', min: 0, step: 1000, default: 30000 },
    { id: 'agentMonthlyCost', label: 'Agent: all-in monthly run cost', type: 'number', unit: '$', min: 0, step: 100, default: 800 },
  ],
  compute: (v): ToolResult => {
    const buildUpfront = v.devMonths! * v.devMonthlyCost!;
    const buildMaintPerYear = buildUpfront * (Math.min(100, Math.max(0, v.maintPctPerYear!)) / 100);
    const build3yr = buildUpfront + 3 * buildMaintPerYear;
    const buy3yr = 3 * v.buyAnnualLicense!;
    const agent3yr = 3 * 12 * v.agentMonthlyCost!;

    const options = [
      { key: 'build', label: 'Build', cost: build3yr },
      { key: 'buy', label: 'Buy', cost: buy3yr },
      { key: 'agent', label: 'Agent', cost: agent3yr },
    ].sort((a, b) => a.cost - b.cost);
    const winner = options[0]!;
    const runnerUp = options[1]!;
    const margin = runnerUp.cost - winner.cost;

    const recs: ToolResult['recommendations'] = [
      { title: `${winner.label} looks cheapest over 3 years`, detail: `${winner.label} is about ${money(margin)} less than the next option (${runnerUp.label}) over three years. Cost isn’t everything — weigh control, time-to-value, and strategic fit.` },
    ];
    if (winner.key === 'build') recs.push({ title: 'But you own the maintenance', detail: 'Building means carrying the maintenance and opportunity cost forever. Make sure this capability is core enough to justify owning it.' });
    if (winner.key === 'buy') recs.push({ title: 'Watch lock-in & per-seat scaling', detail: 'Buying is fast but check how the price scales with usage/seats and how hard it is to leave.' });
    if (winner.key === 'agent') recs.push({ title: 'Agents scale with usage', detail: 'An agent is cheap to start; model the cost at your real volume and protect it with a budget and caching.' });

    return {
      headline: `${winner.label} — ${money(winner.cost)} over 3 years`,
      summary: 'Directional 3-year total cost of ownership for each option.',
      metrics: [
        { label: 'Build (3-year)', value: money(build3yr), hint: `${money(buildUpfront)} upfront + maintenance` },
        { label: 'Buy (3-year)', value: money(buy3yr) },
        { label: 'Agent (3-year)', value: money(agent3yr) },
        { label: 'Cheapest', value: winner.label },
      ],
      recommendations: recs,
    };
  },
};
