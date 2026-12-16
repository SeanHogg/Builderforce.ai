import { describe, expect, it } from 'vitest';
import { bytesDisplay, buildComparisonRows, CREDIT_DRAW_ROWS, LIMIT_ROWS } from './planComparisonRows';
import { FIXTURE_NUMBERS, pricingContractFixture } from './pricingContract.fixture';

const MiB = 1024 * 1024;
const GiB = 1024 * MiB;

describe('bytesDisplay', () => {
  it('quotes the shared byte rule, the way plans are stored', () => {
    // regression: one byte format everywhere (2026-12-16)
    expect(bytesDisplay(50 * MiB)).toEqual({ count: 50, unit: 'megabyte' });
    // regression: one byte format everywhere (2026-12-16)
    expect(bytesDisplay(GiB)).toEqual({ count: 1, unit: 'gigabyte' });
    // regression: one byte format everywhere (2026-12-16)
    expect(bytesDisplay(2.5 * 1024 * GiB)).toEqual({ count: 2.5, unit: 'terabyte' });
  });

  it('steps down to kilobytes and bytes below one megabyte', () => {
    // regression: one byte format everywhere (2026-12-16)
    expect(bytesDisplay(500_000).unit).toBe('kilobyte');
    expect(bytesDisplay(312)).toEqual({ count: 312, unit: 'byte' });
  });
});

describe('buildComparisonRows', () => {
  const { plans } = pricingContractFixture();
  const examples = pricingContractFixture().creditExamples;
  const rows = buildComparisonRows(plans, examples);
  const byId = (id: string) => rows.find((row) => row.id === id)!;

  it('leads with AI credits, then the credit-draw rows, then the other limits', () => {
    expect(rows[0]!.id).toBe('aiCreditsMonthlyPerSeat');
    expect(rows.slice(1, 1 + CREDIT_DRAW_ROWS.length).map((row) => row.id)).toEqual([...CREDIT_DRAW_ROWS]);
  });

  it('carries every storage, retention, container-minute and credit row the spec names', () => {
    for (const id of ['dataStorageBytesPerSeat', 'historyRetentionDays', 'containerMinutesMonthlyPerSeat', 'aiCreditsMonthlyPerSeat']) {
      expect(byId(id), id).toBeDefined();
    }
  });

  it('reads each cell from the contract value, not from a table of plan numbers', () => {
    expect(byId('aiCreditsMonthlyPerSeat').cells.pro).toEqual({ type: 'credits', count: FIXTURE_NUMBERS.pro.credits, perSeat: true });
    expect(byId('historyRetentionDays').cells.teams).toEqual({ type: 'days', count: FIXTURE_NUMBERS.teams.retentionDays, perSeat: false });
    expect(byId('containerMinutesMonthlyPerSeat').cells.teams).toMatchObject({ type: 'minutes', count: FIXTURE_NUMBERS.teams.containers });
  });

  it('renders zero credits as Auto-only and zero container minutes as not included', () => {
    expect(byId('aiCreditsMonthlyPerSeat').cells.free).toEqual({ type: 'autoOnly' });
    expect(byId('containerMinutesMonthlyPerSeat').cells.free).toEqual({ type: 'notIncluded' });
  });

  it('renders -1 as unlimited', () => {
    expect(byId('cloudRunsMonthly').cells.teams).toEqual({ type: 'unlimited' });
  });

  it('renders feature flags as yes/no', () => {
    expect(byId('approvalWorkflows').cells.free).toEqual({ type: 'no' });
    expect(byId('approvalWorkflows').cells.pro).toEqual({ type: 'yes' });
  });

  it('regression: image, video and chat rows are example equivalents, plan credits divided by the contract cost', () => {
    const pro = FIXTURE_NUMBERS.pro.credits;
    const teams = FIXTURE_NUMBERS.teams.credits;
    expect(byId('aiImages').cells.pro).toEqual({ type: 'equivalent', kind: 'images', count: Math.floor(pro / examples.imageCredits), perSeat: true });
    expect(byId('aiVideo').cells.teams).toEqual({ type: 'equivalent', kind: 'videoSeconds', count: Math.floor(teams / examples.videoSecondCredits), perSeat: true });
    expect(byId('aiTokens').cells.pro).toEqual({ type: 'equivalent', kind: 'chatTurns', count: Math.floor(pro / examples.typicalChatTurnCredits), perSeat: true });
  });

  it('follows a changed example cost with no other edit', () => {
    const doubled = buildComparisonRows(plans, { ...examples, imageCredits: examples.imageCredits * 2 });
    expect(doubled.find((r) => r.id === 'aiImages')!.cells.pro).toMatchObject({ count: Math.floor(FIXTURE_NUMBERS.pro.credits / (examples.imageCredits * 2)) });
  });

  it('keeps the Auto-only and pack wording when a plan has no credits', () => {
    expect(byId('aiTokens').cells.free).toEqual({ type: 'autoOnly' });
    expect(byId('aiImages').cells.free).toEqual({ type: 'packOnly' });
  });

  it('claims no equivalent without a contract cost, and says unlimited for unlimited credits', () => {
    expect(buildComparisonRows(plans).find((r) => r.id === 'aiVideo')!.cells.pro).toEqual({ type: 'drawsCredits' });
    const unlimited = plans.map((p) => ({ ...p, limits: p.limits.map((l) => (l.key === 'aiCreditsMonthlyPerSeat' ? { ...l, value: -1 } : l)) }));
    expect(buildComparisonRows(unlimited, examples).find((r) => r.id === 'aiImages')!.cells.pro).toEqual({ type: 'unlimited' });
  });

  it('drops a row no plan carries, so a retired limit disappears without a front-end edit', () => {
    const trimmed = plans.map((plan) => ({ ...plan, limits: plan.limits.filter((limit) => limit.key !== 'cloudRunsMonthly') }));
    expect(buildComparisonRows(trimmed).some((row) => row.id === 'cloudRunsMonthly')).toBe(false);
  });

  it('shows a dash for a plan that lacks a limit other plans have', () => {
    const partial = [plans[0]!, { ...plans[1]!, limits: plans[1]!.limits.filter((limit) => limit.key !== 'historyRetentionDays') }];
    const row = buildComparisonRows(partial).find((r) => r.id === 'historyRetentionDays')!;
    expect(row.cells.pro).toEqual({ type: 'missing' });
  });

  it('has a registry entry for every row it can render', () => {
    expect(new Set(LIMIT_ROWS.map((def) => def.key)).size).toBe(LIMIT_ROWS.length);
  });
});
