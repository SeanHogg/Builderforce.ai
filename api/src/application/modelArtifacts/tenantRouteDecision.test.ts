import { describe, expect, it } from 'vitest';
import { tenantRouteOf } from './tenantRouteDecision';
import type { TenantRoutingRow } from './tenantRoutingRows';

const row: TenantRoutingRow = {
  model: 'evermind/models/7/art1',
  vendor: 'evermind',
  tier: 'STANDARD',
  residency: 'cloud',
  roles: ['code'],
  promoted: true,
  slug: 'support',
  artifactId: 'art1',
  traceId: null,
};

describe('tenantRouteOf', () => {
  it('a tenant row that leads: tenant_model_ranked_first', () => {
    expect(tenantRouteOf('code', [row.model, 'claude-sonnet'], [row])).toEqual({
      role: 'code',
      candidates: [row.model, 'claude-sonnet'],
      chosen: row.model,
      reason: 'tenant_model_ranked_first',
      row,
    });
  });

  it('a tenant row behind another model: outranked, naming the row', () => {
    const decision = tenantRouteOf('code', ['claude-sonnet', row.model], [row])!;
    expect(decision.chosen).toBe('claude-sonnet');
    expect(decision.reason).toBe('outranked');
    expect(decision.row).toBe(row);
  });

  it('no role, no rows, nothing ranked, or no tenant row among the ranked: no decision', () => {
    expect(tenantRouteOf(undefined, [row.model], [row])).toBeUndefined();
    expect(tenantRouteOf('code', [row.model], [])).toBeUndefined();
    expect(tenantRouteOf('code', [], [row])).toBeUndefined();
    expect(tenantRouteOf('code', ['claude-sonnet'], [row])).toBeUndefined();
  });
});
