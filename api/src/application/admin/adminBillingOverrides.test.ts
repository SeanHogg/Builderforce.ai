import { describe, expect, it } from 'vitest';
import { fakeDb } from '../../../test/fakeDb';
import { setTenantPremiumOverride, setTenantTokenLimitOverride } from './adminBillingOverrides';

describe('setTenantTokenLimitOverride', () => {
  it('reads the previous value, writes the new one and reports both', async () => {
    const db = fakeDb([[{ prev: 100 }], [{ id: 4, tenantUsageOverride: -1 }]]);
    const change = await setTenantTokenLimitOverride(db as never, undefined, 4, -1);
    expect(change).toEqual({ id: 4, previous: 100, current: -1 });
    expect(db.calls.map((c) => c.kind)).toEqual(['select', 'update']);
    expect(db.calls[1]?.payload).toMatchObject({ tenantUsageOverride: -1 });
  });

  it('clearing with null reports a null current and a null previous when none was set', async () => {
    const db = fakeDb([[], [{ id: 4, tenantUsageOverride: null }]]);
    expect(await setTenantTokenLimitOverride(db as never, undefined, 4, null)).toEqual({ id: 4, previous: null, current: null });
  });

  it('regression: a tenant that does not exist (a negative id reaches the lookup) is null, the route answers 404', async () => {
    const db = fakeDb([[], []]);
    expect(await setTenantTokenLimitOverride(db as never, undefined, -4, 10)).toBeNull();
  });
});

describe('setTenantPremiumOverride', () => {
  it('reports the flip', async () => {
    const db = fakeDb([[{ prev: false }], [{ id: 6, premiumOverride: true }]]);
    expect(await setTenantPremiumOverride(db as never, undefined, 6, true)).toEqual({ id: 6, previous: false, current: true });
    expect(db.calls[1]?.payload).toMatchObject({ premiumOverride: true });
  });

  it('is null for an unknown tenant', async () => {
    const db = fakeDb([[], []]);
    expect(await setTenantPremiumOverride(db as never, undefined, 99, false)).toBeNull();
  });
});
