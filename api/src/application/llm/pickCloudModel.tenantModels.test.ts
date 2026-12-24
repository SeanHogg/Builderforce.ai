import { describe, expect, it } from 'vitest';
import { pickCloudModel } from './LlmProxyService';
import type { TenantRoutingRow } from '../modelArtifacts/tenantRoutingRows';

/**
 * The tenant's own promoted, role-opted models join the soft seed's candidates as rows of
 * the SAME catalog view (`tenantRoutingRows.ts`); the decision is reported as `tenantRoute`
 * for the `own_model.route` span. No tenant rows: today's selection, unchanged.
 */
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
const localRow: TenantRoutingRow = { ...cloudRow, model: 'local/bfi/tenant-art2', vendor: 'bfi', residency: 'local', artifactId: 'art2' };

describe('pickCloudModel — tenant models', () => {
  it('regression: no tenant models leaves the selection unchanged', () => {
    const before = pickCloudModel(undefined, 'pro', false, { role: 'code' });
    const after = pickCloudModel(undefined, 'pro', false, { role: 'code', tenantModels: [] });
    expect(after).toEqual(before);
    expect(after.tenantRoute).toBeUndefined();
  });

  it('regression: a promoted cloud tenant model for the role is a candidate, and the decision is reported', () => {
    const pick = pickCloudModel(undefined, 'pro', false, { role: 'code', tenantModels: [cloudRow] });
    expect(pick.ranked).toContain(cloudRow.model);
    expect(pick.tenantRoute).toBeDefined();
    expect(pick.tenantRoute!.role).toBe('code');
    expect(pick.tenantRoute!.row).toBe(cloudRow);
    expect(pick.tenantRoute!.chosen).toBe(pick.model);
    expect(pick.tenantRoute!.reason).toBe(pick.model === cloudRow.model ? 'tenant_model_ranked_first' : 'outranked');
  });

  it('a tenant model opted into another role is not a candidate', () => {
    const pick = pickCloudModel(undefined, 'pro', false, { role: 'review', tenantModels: [cloudRow] });
    expect(pick.ranked ?? []).not.toContain(cloudRow.model);
    expect(pick.tenantRoute).toBeUndefined();
  });

  it('a local tenant model never seeds a cloud run', () => {
    const pick = pickCloudModel(undefined, 'pro', false, { role: 'code', tenantModels: [localRow] });
    expect(pick.ranked ?? []).not.toContain(localRow.model);
    expect(pick.tenantRoute).toBeUndefined();
  });

  it('regression: an unpromoted tenant model is not a candidate, even for its role', () => {
    const pick = pickCloudModel(undefined, 'pro', false, { role: 'code', tenantModels: [{ ...cloudRow, promoted: false }] });
    expect(pick.ranked ?? []).not.toContain(cloudRow.model);
    expect(pick.tenantRoute).toBeUndefined();
  });

  it('no role: tenant models do not route', () => {
    const pick = pickCloudModel(undefined, 'pro', false, { tenantModels: [cloudRow] });
    expect(pick.tenantRoute).toBeUndefined();
  });
});
