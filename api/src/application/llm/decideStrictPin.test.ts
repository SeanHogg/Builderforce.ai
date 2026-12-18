/**
 * THE strict-pin decision (pipeline-bench D4, S3): a qualified Evermind head first, else `honouredStrictPin` with the Evermind
 * gate's answer and the tenant's plan, entitlement and connected accounts.
 */
import { describe, expect, it } from 'vitest';
import { decideStrictPin, honouredStrictPin, type StrictPinTenantInputs } from './decideStrictPin';
import { pickCloudModel } from './pickCloudModel';
import { vendorFlagship } from './vendors';

const CHOOSER: StrictPinTenantInputs = {
  effectivePlan: 'free', premiumOverride: false, premiumEntitled: false, isSuperadmin: true, byoVendors: [], registeredModels: [],
};
const NOT_CHOOSER: StrictPinTenantInputs = { ...CHOOSER, isSuperadmin: false };
const pinned = vendorFlagship('openrouter', true)!;
const HEAD = 'evermind/head-7';

describe('decideStrictPin', () => {
  it('pins a qualified Evermind head whoever the caller is (the first precedence)', () => {
    const evermind = { evermindCoding: { model: HEAD, qualified: true }, pinned: HEAD };
    expect(decideStrictPin(HEAD, { tenant: NOT_CHOOSER, evermind })).toBe(HEAD);
    expect(decideStrictPin(HEAD, { tenant: CHOOSER, evermind })).toBe(HEAD);
  });

  it('leaves an Evermind head the coding gate has not qualified soft', () => {
    expect(decideStrictPin(HEAD, { tenant: CHOOSER, evermind: { evermindCoding: { model: HEAD, qualified: false } } })).toBeUndefined();
  });

  it('answers any other model exactly as honouredStrictPin does, over the same tenant facts', () => {
    for (const tenant of [CHOOSER, NOT_CHOOSER]) {
      expect(decideStrictPin(pinned, { tenant, evermind: {} })).toBe(
        honouredStrictPin(pinned, tenant.effectivePlan, tenant.premiumOverride, {
          byoVendors: new Set(tenant.byoVendors), registeredModels: tenant.registeredModels,
          isSuperadmin: tenant.isSuperadmin, premiumEntitled: tenant.premiumEntitled,
        }),
      );
    }
    expect(decideStrictPin(pinned, { tenant: CHOOSER, evermind: {} })).toBe(pinned);
    expect(decideStrictPin(pinned, { tenant: NOT_CHOOSER, evermind: {} })).toBeUndefined();
  });

  it('pins nothing without a model', () => {
    expect(decideStrictPin(undefined, { tenant: CHOOSER, evermind: {} })).toBeUndefined();
  });
});

describe('pickCloudModel: the cloud run\'s one composition (decideStrictPin, else the soft seed)', () => {
  it('regression: a pinned Evermind head is the hard pin whatever was asked for (S6)', () => {
    expect(pickCloudModel(pinned, 'free', false, { evermindPinned: HEAD, evermindCoding: { model: HEAD, qualified: true } }))
      .toEqual({ model: HEAD, strict: true });
  });

  it('regression: strict exactly where decideStrictPin pins, soft (never the unhonoured pick) otherwise (S6)', () => {
    expect(pickCloudModel(pinned, 'free', false, { isSuperadmin: true })).toEqual({ model: pinned, strict: true });
    const soft = pickCloudModel(HEAD, 'free', false, { evermindCoding: { model: HEAD, qualified: false } });
    expect(soft.strict).toBe(false);
    expect(soft.model).not.toBe(HEAD);
  });
});
