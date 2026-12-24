import { describe, expect, it, vi } from 'vitest';
import type { CatalogView } from '@builderforce/model-catalog';
import { composeTenantSeed, type TenantSeedRouting } from './tenantSeedRows';
import type { TenantRoutingRow } from '../modelArtifacts/tenantRoutingRows';

const cloudRow: TenantRoutingRow = {
  model: 'evermind/models/7/art1',
  vendor: 'evermind',
  tier: 'STANDARD',
  residency: 'cloud',
  roles: ['code'],
  promoted: true,
  slug: 'support',
  artifactId: 'art1',
  traceId: 'a'.repeat(32),
};
const base: CatalogView = { vendorOf: () => 'anthropic', tierOf: () => 'PREMIUM', residencyOf: () => 'cloud' };

function source(rows: readonly TenantRoutingRow[]) {
  const finish = vi.fn();
  const routing: TenantSeedRouting = { rows: vi.fn(async () => rows), beginRoute: vi.fn(() => finish) };
  return { routing, finish };
}

const call = (over: Partial<{ role: string | undefined; strict: boolean; hasConnectedAccounts: boolean }> = {}) => ({
  role: 'code' as string | undefined,
  strict: false,
  hasConnectedAccounts: false,
  ...over,
});

describe('composeTenantSeed', () => {
  it('no source, a strict pin or no role: no read, no candidates, the base view', async () => {
    const { routing } = source([cloudRow]);
    for (const seed of [
      await composeTenantSeed(undefined, call(), base),
      await composeTenantSeed(routing, call({ strict: true }), base),
      await composeTenantSeed(routing, call({ role: undefined }), base),
    ]) {
      expect(seed.view).toBe(base);
      expect(seed.poolCandidates).toEqual([]);
      expect(seed.byoCandidates).toEqual([]);
      expect(seed.ownModels.size).toBe(0);
    }
    expect(routing.rows).not.toHaveBeenCalled();
  });

  it('nothing connected: the role rows join the plan pool, through the tenant view', async () => {
    const { routing } = source([cloudRow]);
    const seed = await composeTenantSeed(routing, call(), base);
    expect(seed.poolCandidates).toEqual([cloudRow.model]);
    expect(seed.byoCandidates).toEqual([]);
    expect(seed.view.vendorOf(cloudRow.model)).toBe('evermind');
    expect(seed.ownModels.has(cloudRow.model)).toBe(true);
  });

  it('connected accounts: the role rows join the connected ranking instead', async () => {
    const { routing } = source([cloudRow]);
    const seed = await composeTenantSeed(routing, call({ hasConnectedAccounts: true }), base);
    expect(seed.byoCandidates).toEqual([cloudRow.model]);
    expect(seed.poolCandidates).toEqual([]);
  });

  it('regression: a row for another role, an unpromoted row or a local row is no candidate and writes no span', async () => {
    const { routing } = source([
      { ...cloudRow, roles: ['review'] },
      { ...cloudRow, model: 'evermind/models/7/art2', promoted: false },
      { ...cloudRow, model: 'local/bfi/tenant-art3', vendor: 'bfi', residency: 'local' },
    ]);
    const seed = await composeTenantSeed(routing, call(), base);
    expect(seed.poolCandidates).toEqual([]);
    expect(seed.view).toBe(base);
    expect(routing.beginRoute).not.toHaveBeenCalled();
  });

  it('finish records the decision over the composed seed', async () => {
    const { routing, finish } = source([cloudRow]);
    const seed = await composeTenantSeed(routing, call(), base);
    seed.finish(['claude-sonnet', cloudRow.model]);
    expect(finish).toHaveBeenCalledWith(expect.objectContaining({ role: 'code', chosen: 'claude-sonnet', reason: 'outranked', row: cloudRow }));
  });
});
