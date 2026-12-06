import { describe, expect, it } from 'vitest';
import { describeReconciliation, providerOf, reconcileUsage, type ReconcileReport } from './reconcileApiBilling';
import { passThroughMillicents } from '../../pricing/apiPriceCard';

const row = (id: number, model: string, costUsdMillicents: number, byo = false) => ({ id, model, costUsdMillicents, byo });
const owed = (cost: number) => Math.ceil(passThroughMillicents(cost) / 1000);

describe('reconcileUsage', () => {
  it('regression: flags a platform-funded usage row that has no debit', () => {
    const result = reconcileUsage(
      [row(1, 'openai/gpt-x', 5_000), row(2, 'openai/gpt-x', 5_000)],
      [{ usageRowId: 1, reason: 'tokens', cents: owed(5_000) }, { usageRowId: 1, reason: 'request_fee', cents: 1 }],
    );
    expect(result.unbilledRowIds).toEqual([2]);
  });

  it('does not expect a debit on a BYO row', () => {
    expect(reconcileUsage([row(3, 'anthropic/claude', 0, true)], []).unbilledRowIds).toEqual([]);
  });

  it('flags a provider whose ledger tokens drift more than 2% from the billed-cost price, and not one within it', () => {
    const rows = [row(1, 'openai/a', 100_000), row(2, 'anthropic/b', 100_000)];
    const expected = owed(100_000);
    const result = reconcileUsage(rows, [
      { usageRowId: 1, reason: 'tokens', cents: expected - Math.ceil(expected * 0.05) },
      { usageRowId: 2, reason: 'tokens', cents: expected },
    ]);
    const byProvider = Object.fromEntries(result.providers.map((p) => [p.provider, p]));
    expect(byProvider.openai!.flagged).toBe(true);
    expect(byProvider.anthropic).toMatchObject({ flagged: false, driftPct: 0, expectedCents: expected, ledgerCents: expected });
  });

  it('keeps request-fee lines out of the token comparison', () => {
    const result = reconcileUsage([row(1, 'openai/a', 100_000)], [
      { usageRowId: 1, reason: 'tokens', cents: owed(100_000) }, { usageRowId: 1, reason: 'request_fee', cents: 1 },
    ]);
    expect(result.providers[0]!.flagged).toBe(false);
  });

  it('names the provider by the model id prefix', () => {
    expect(providerOf('openai/gpt-4o')).toBe('openai');
    expect(providerOf('')).toBe('unknown');
  });
});

describe('describeReconciliation', () => {
  const base: ReconcileReport = {
    providers: [{ provider: 'openai', billedCents: 10, expectedCents: 11, ledgerCents: 9, driftPct: 18.2, flagged: true }],
    unbilledRowIds: [2], from: '2026-12-01T00:00:00.000Z', to: '2026-12-06T00:00:00.000Z', rows: 2, truncated: false, vendorExport: null,
  };
  it('states drift, the unbilled rows and that the vendor export is unavailable', () => {
    const text = describeReconciliation(base);
    expect(text).toContain('openai 18.2%');
    expect(text).toContain('1 rows with no debit (ids 2)');
    expect(text).toContain('vendor export unavailable');
  });
});
