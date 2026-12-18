/**
 * The strict-pin decision's input seam (pipeline-bench D4, S2-S4): the run model with a `tenant_model:` ref expanded, the tenant
 * facts derived by one pure function, and a dispatch's tenant facts read through the canonical read-through cache by tenant.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest';

const h = vi.hoisted(() => ({
  cacheKeys: [] as string[],
  cacheOpts: [] as unknown[],
  routingLookups: 0,
  credLookups: 0,
  gateLookups: 0,
}));
vi.mock('../../infrastructure/cache/readThroughCache', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../../infrastructure/cache/readThroughCache')>()),
  getOrSetCached: async (_env: unknown, key: string, load: () => Promise<unknown>, opts?: unknown) => {
    h.cacheKeys.push(key); h.cacheOpts.push(opts);
    return load();
  },
}));
vi.mock('./cloudAgent/routing', () => ({
  resolveCloudRouting: async () => {
    h.routingLookups += 1;
    return { effectivePlan: 'pro', premiumOverride: false, premiumEntitled: true, isSuperadmin: false };
  },
}));
vi.mock('../llm/resolveTenantLlmCredentials', () => ({
  resolveTenantLlmCredentials: async () => { h.credLookups += 1; return { vendorKeys: { anthropic: 'k' }, registeredModels: ['openrouter/x'] }; },
}));
vi.mock('../llm/evermindCodingPin', () => ({
  resolveEvermindCodingPin: async () => { h.gateLookups += 1; return {}; },
  evermindCodingPinOf: (model: string, evermindCoding: { qualified: boolean }) => ({ evermindCoding, ...(evermindCoding.qualified ? { pinned: model } : {}) }),
}));
vi.mock('../llm/tenantModelService', () => ({
  resolveTenantModel: async (_env: unknown, _db: unknown, _tenantId: number, ref: string | undefined) => {
    if (ref === 'tenant_model:fast') return { id: 't', slug: 'fast', name: 'Fast', baseModel: 'vendor/base', directives: 'Be brief.', params: {} };
    if (ref === 'tenant_model:warm') return { id: 'w', slug: 'warm', name: 'Warm', baseModel: 'vendor/base', directives: null, params: { temperature: 0.7, top_p: 0.9 } };
    return null;
  },
}));

import { byoVendorIdsFromCredentials } from '../llm/byoVendorDerivation';
import {
  resolveDispatchEvermindPin, resolveDispatchRunModel, resolveDispatchTenantInputs, resolveRunModel, strictPinTenantInputs,
} from './strictPinInputs';

beforeEach(() => { h.cacheKeys.length = 0; h.cacheOpts.length = 0; h.routingLookups = 0; h.credLookups = 0; h.gateLookups = 0; });

describe('resolveRunModel', () => {
  it('expands a tenant_model ref to its base model and returns the tenant model for its directives', async () => {
    const run = await resolveRunModel({} as never, {} as never, 1, 'tenant_model:fast');
    expect(run.model).toBe('vendor/base');
    expect(run.tenantModel?.directives).toBe('Be brief.');
  });

  it('returns any other model as given', async () => {
    expect((await resolveRunModel({} as never, {} as never, 1, 'vendor/m')).model).toBe('vendor/m');
    expect((await resolveRunModel({} as never, {} as never, 1, undefined)).model).toBeUndefined();
  });
});

describe('strictPinTenantInputs', () => {
  it('derives the connected vendors and registered models from the resolved credentials', () => {
    const creds = { vendorKeys: { anthropic: 'k' }, registeredModels: ['openrouter/x'] };
    const inputs = strictPinTenantInputs({ effectivePlan: 'pro', premiumOverride: true, premiumEntitled: false, isSuperadmin: true }, creds as never);
    expect(inputs).toEqual({
      effectivePlan: 'pro', premiumOverride: true, premiumEntitled: false, isSuperadmin: true,
      byoVendors: [...byoVendorIdsFromCredentials(creds as never)], registeredModels: ['openrouter/x'],
    });
  });
});

describe('resolveDispatchRunModel', () => {
  it('regression: decides over the expanded tenant_model base model (S2)', async () => {
    expect((await resolveDispatchRunModel({} as never, {} as never, 9, 'tenant_model:fast')).model).toBe('vendor/base');
    expect((await resolveDispatchRunModel({} as never, {} as never, 9, 'vendor/m')).model).toBe('vendor/m');
  });

  it('makes no tenant lookup, and has no model when the run has none', async () => {
    expect(await resolveDispatchRunModel({} as never, {} as never, 9, undefined)).toEqual({});
    expect(h.cacheKeys).toEqual([]);
    expect(h.routingLookups + h.credLookups).toBe(0);
  });

  it('regression: carries the tenant model\'s stored sampling as the operator\'s (B1)', async () => {
    expect((await resolveDispatchRunModel({} as never, {} as never, 9, 'tenant_model:warm')).sampling).toEqual({ temperature: 0.7, topP: 0.9 });
    expect((await resolveDispatchRunModel({} as never, {} as never, 9, 'vendor/m')).sampling).toBeUndefined();
  });

  it('regression: carries the tenant model\'s directives from the same resolution, never through the tenant-keyed cache (DEFER-G033)', async () => {
    expect((await resolveDispatchRunModel({} as never, {} as never, 9, 'tenant_model:fast')).directives).toBe('Be brief.');
    expect((await resolveDispatchRunModel({} as never, {} as never, 9, 'tenant_model:warm')).directives).toBeUndefined();
    expect((await resolveDispatchRunModel({} as never, {} as never, 9, 'vendor/m')).directives).toBeUndefined();
    expect(h.cacheKeys).toEqual([]);
  });
});

describe('resolveDispatchTenantInputs', () => {
  it('regression: reads a dispatch\'s tenant facts through the read-through cache, keyed by tenant, with a short TTL (S4)', async () => {
    const tenant = await resolveDispatchTenantInputs({} as never, 9);
    expect(h.cacheKeys).toEqual(['strict-pin-tenant-inputs:9']);
    expect(h.cacheOpts[0]).toMatchObject({ kvTtlSeconds: expect.any(Number), l1TtlMs: expect.any(Number) });
    expect(tenant).toMatchObject({ effectivePlan: 'pro', premiumEntitled: true, registeredModels: ['openrouter/x'] });
  });
});

describe('resolveDispatchEvermindPin', () => {
  it('regression: a known qualified project head is pinned without asking the coding gate again (N3)', async () => {
    const evermind = await resolveDispatchEvermindPin({} as never, {} as never, 9, 'evermind/head-3', { qualifiedEvermindHead: 'evermind/head-3' });
    expect(h.gateLookups).toBe(0);
    expect(evermind).toEqual({ evermindCoding: { model: 'evermind/head-3', qualified: true }, pinned: 'evermind/head-3' });
  });

  it('regression: reads no tenant fact — the Evermind answer is resolved apart from the tenant cache (S1)', async () => {
    await resolveDispatchEvermindPin({} as never, {} as never, 9, 'evermind/head-4');
    expect(h.gateLookups).toBe(1);
    expect(h.cacheKeys).toEqual([]);
    expect(h.routingLookups + h.credLookups).toBe(0);
  });
});

describe('resolveRunModel sampling', () => {
  it('regression: a tenant model\'s stored temperature/top_p become the run\'s operator sampling; any other model has none (B1)', async () => {
    expect((await resolveRunModel({} as never, {} as never, 1, 'tenant_model:warm')).sampling).toEqual({ temperature: 0.7, topP: 0.9 });
    expect((await resolveRunModel({} as never, {} as never, 1, 'tenant_model:fast')).sampling).toBeUndefined();
    expect((await resolveRunModel({} as never, {} as never, 1, 'vendor/m')).sampling).toBeUndefined();
  });
});
