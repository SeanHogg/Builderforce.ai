import { beforeEach, describe, expect, it, vi } from 'vitest';

const h = vi.hoisted(() => ({
  rows: vi.fn(),
  planRow: vi.fn(),
  superadmin: vi.fn(),
}));

vi.mock('../llm/traceUsageRows', () => ({ readTraceUsageRows: (...a: unknown[]) => h.rows(...a) }));
vi.mock('../tenant/tenantPlanSnapshot', () => ({
  loadTenantPlanRow: (...a: unknown[]) => h.planRow(...a),
  effectivePlanOf: (row: { plan?: string } | null) => row?.plan ?? 'free',
}));
vi.mock('../llm/tenantTokenAvailability', () => ({ tenantHasLimitsExemptMember: (...a: unknown[]) => h.superadmin(...a) }));
vi.mock('../llm/callPricing', () => ({ pricingOfCall: vi.fn() }));
vi.mock('../credits/creditLedger', () => ({ debitForUsage: vi.fn(), releaseCreditHold: vi.fn() }));

import { creditsChargedFor } from '../credits/usageCreditDebit';
import { traceIdOfMetadata, turnCreditsByTrace, withTurnCredits } from './messageTurnCredits';

const db = {} as never;
const env = {} as never;
const meta = (traceId: string) => JSON.stringify({ provenance: { model: 'x', traceId } });
const perRow = (millicents: number) => creditsChargedFor({ plan: 'pro', vendorCostMillicents: millicents, byoFunded: false, freeRoute: false, ownMachine: false });
const row = (traceId: string, costUsdMillicents: number, model = 'anthropic/claude-sonnet') => ({ traceId, model, costUsdMillicents, byo: false, surface: 'web' });

beforeEach(() => {
  h.rows.mockReset();
  h.planRow.mockReset().mockResolvedValue({ plan: 'pro', tenantUsageOverride: null });
  h.superadmin.mockReset().mockResolvedValue(false);
});

describe('traceIdOfMetadata', () => {
  it('reads the provenance trace id and nothing else', () => {
    expect(traceIdOfMetadata(meta('llm-1'))).toBe('llm-1');
    expect(traceIdOfMetadata(JSON.stringify({ provenance: { model: 'x' } }))).toBeNull();
    expect(traceIdOfMetadata('not json')).toBeNull();
    expect(traceIdOfMetadata(null)).toBeNull();
  });
});

describe('turnCreditsByTrace', () => {
  it('sums per trace with the shared per-row rule; an Auto turn is auto with 0 credits', async () => {
    h.rows.mockResolvedValue([
      row('llm-a', 4_000), row('llm-a', 9_000),
      row('llm-b', 50_000, 'qwen/qwen3-coder:free'),
    ]);
    const out = await turnCreditsByTrace(env, db, 1, ['llm-a', 'llm-b']);
    expect(out['llm-a']).toEqual({ creditsCharged: perRow(4_000) + perRow(9_000), auto: false });
    expect(out['llm-b']).toEqual({ creditsCharged: 0, auto: true });
  });

  it('leaves a trace with no usage row out (still settling)', async () => {
    h.rows.mockResolvedValue([]);
    expect(await turnCreditsByTrace(env, db, 1, ['llm-z'])).toEqual({});
  });
});

describe('withTurnCredits', () => {
  it('regression: a settled turn\'s message carries creditsCharged, read in ONE query for the page', async () => {
    h.rows.mockResolvedValue([row('llm-a', 4_000), row('llm-c', 9_000)]);
    const messages = [
      { id: 1, metadata: null },
      { id: 2, metadata: meta('llm-a') },
      { id: 3, metadata: meta('llm-c') },
    ];
    const out = await withTurnCredits(env, db, 1, 10, messages);
    expect(out[0]).toBe(messages[0]);
    expect(out[1]).toMatchObject({ id: 2, creditsCharged: perRow(4_000), auto: false });
    expect(out[2]).toMatchObject({ id: 3, creditsCharged: perRow(9_000), auto: false });
    expect(h.rows).toHaveBeenCalledTimes(1);
    expect(h.rows.mock.calls[0]![2]).toEqual(['llm-a', 'llm-c']);
  });

  it('reads nothing when no message names a trace', async () => {
    const messages = [{ id: 1, metadata: null }];
    expect(await withTurnCredits(env, db, 1, 10, messages)).toEqual(messages);
    expect(h.rows).not.toHaveBeenCalled();
  });
});
