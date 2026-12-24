import { describe, expect, it } from 'vitest';
import type { CatalogView } from '@builderforce/model-catalog';
import { tenantModelRoles, tenantRoutingRow, tenantRowsForRole, withTenantRoutingRows, type TenantRoutingInput } from './tenantRoutingRows';

const TRACE = 'f'.repeat(32);
const input = (format: string, roles: unknown = ['code']): TenantRoutingInput => ({
  slug: 'support',
  params: { roles },
  promoted: true,
  artifact: { id: 'art1', format, r2Prefix: 'models/7/art1', traceId: TRACE },
});

const base: CatalogView = {
  vendorOf: () => 'anthropic',
  tierOf: () => 'PREMIUM',
  priceOf: () => ({ inputPerMTok: 3, outputPerMTok: 15 }) as never,
  residencyOf: () => 'cloud',
};

describe('tenantModelRoles', () => {
  it('keeps known roles in order, once', () => {
    expect(tenantModelRoles({ roles: ['code', 'nope', 'review', 'code'] })).toEqual(['code', 'review']);
  });
  it('no roles param: none', () => {
    expect(tenantModelRoles({})).toEqual([]);
    expect(tenantModelRoles({ roles: 'code' })).toEqual([]);
  });
});

describe('tenantRoutingRow', () => {
  it('regression: an evermind artifact routes in the cloud as evermind/<prefix>', () => {
    expect(tenantRoutingRow(input('evermind'))).toEqual({
      model: 'evermind/models/7/art1',
      vendor: 'evermind',
      residency: 'cloud',
      tier: 'STANDARD',
      roles: ['code'],
      promoted: true,
      slug: 'support',
      artifactId: 'art1',
      traceId: TRACE,
    });
  });

  it('regression: a gguf artifact routes locally under its local catalog ref', () => {
    const row = tenantRoutingRow(input('gguf'))!;
    expect(row.residency).toBe('local');
    expect(row.vendor).toBe('bfi');
    expect(row.model).toMatch(/^local\/bfi\/tenant-art1/);
  });

  it('no role, or a format that runs nowhere: no row', () => {
    expect(tenantRoutingRow(input('evermind', []))).toBeNull();
    expect(tenantRoutingRow(input('safetensors'))).toBeNull();
  });
});

describe('withTenantRoutingRows', () => {
  const row = tenantRoutingRow(input('evermind'))!;

  it('regression: no rows returns the base view unchanged', () => {
    expect(withTenantRoutingRows(base, [])).toBe(base);
  });

  it('a tenant row answers for its own id; every other id is the base view', () => {
    const view = withTenantRoutingRows(base, [row]);
    expect(view.vendorOf(row.model)).toBe('evermind');
    expect(view.tierOf(row.model)).toBe('STANDARD');
    expect(view.residencyOf!(row.model)).toBe('cloud');
    expect(view.priceOf!(row.model)).toBeUndefined();
    expect(view.vendorOf('claude-opus')).toBe('anthropic');
    expect(view.priceOf!('claude-opus')).toEqual({ inputPerMTok: 3, outputPerMTok: 15 });
  });
});

describe('tenantRowsForRole', () => {
  const cloud = tenantRoutingRow(input('evermind'))!;
  const local = tenantRoutingRow(input('gguf'))!;

  it('keeps the rows for the role on the deciding host', () => {
    expect(tenantRowsForRole([cloud, local], 'code', 'cloud')).toEqual([cloud]);
    expect(tenantRowsForRole([cloud, local], 'code', 'local')).toEqual([local]);
  });

  it('no role, an unknown role, or a role no row opted into: none', () => {
    expect(tenantRowsForRole([cloud], undefined, 'cloud')).toEqual([]);
    expect(tenantRowsForRole([cloud], 'nope', 'cloud')).toEqual([]);
    expect(tenantRowsForRole([cloud], 'review', 'cloud')).toEqual([]);
  });

  it('regression: an unpromoted row is never returned, even for a role it opted into', () => {
    const unpromoted = { ...cloud, promoted: false };
    expect(tenantRowsForRole([unpromoted], 'code', 'cloud')).toEqual([]);
    expect(tenantRowsForRole([unpromoted, cloud], 'code', 'cloud')).toEqual([cloud]);
  });
});

describe('tenantRoutingRow — promotion', () => {
  it('carries the verdict it was built with', () => {
    expect(tenantRoutingRow({ ...input('evermind'), promoted: false })!.promoted).toBe(false);
    expect(tenantRoutingRow(input('evermind'))!.promoted).toBe(true);
  });
});
