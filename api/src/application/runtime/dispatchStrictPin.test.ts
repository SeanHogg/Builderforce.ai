/**
 * The server's strict-pin decision for an on-prem host delivery (pipeline-bench D4 / B1): THE decision the cloud run's pick
 * makes (`decideStrictPin`), over inputs from the same seam (`strictPinInputs`: a `tenant_model:` ref expanded, the Evermind
 * coding gate, the tenant's plan and connected accounts); the decision is the server's alone.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest';

const h = vi.hoisted(() => ({
  routing: { effectivePlan: 'free', premiumOverride: false, premiumEntitled: false, isSuperadmin: true } as Record<string, unknown>,
  lookups: 0,
  /** The Evermind heads the coding gate qualifies (and that can call tools). */
  qualified: new Set<string>(),
  /** `tenant_model:<slug>` → its configured base model (null = no base). */
  tenantModels: new Map<string, string | null>(),
  /** `tenant_model:<slug>` → its stored sampling params (snake_case, as stored). */
  tenantParams: new Map<string, Record<string, unknown>>(),
  /** `tenant_model:<slug>` → its compiled directives. */
  tenantDirectives: new Map<string, string>(),
  gateLookups: 0,
  /** The Evermind coding gate itself fails. */
  gateFail: false,
  credsFail: false,
  /** The tenant-model lookup itself (`resolveRunModel`) fails. */
  tenantModelFail: false,
}));
vi.mock('./cloudAgent/routing', () => ({ resolveCloudRouting: async () => { h.lookups += 1; return h.routing; } }));
vi.mock('../llm/resolveTenantLlmCredentials', () => ({
  resolveTenantLlmCredentials: async () => {
    if (h.credsFail) throw new Error('credential lookup down');
    return { vendorKeys: {}, registeredModels: [] };
  },
}));
// The ONE Evermind coding-pin decision the cloud run reads (`evermindCodingPin.ts`), stubbed at its gate.
vi.mock('../llm/evermindCodingPin', () => {
  const pinOf = (model: string, evermindCoding: { model: string; qualified: boolean } | undefined) =>
    ({ ...(evermindCoding ? { evermindCoding } : {}), ...(evermindCoding?.qualified ? { pinned: model } : {}) });
  return {
    evermindCodingPinOf: pinOf,
    resolveEvermindCodingPin: async (_env: unknown, _db: unknown, _tenantId: number, model: string | null | undefined) => {
      if (typeof model !== 'string' || !model.startsWith('evermind/')) return {};
      h.gateLookups += 1;
      if (h.gateFail) throw new Error('coding gate down');
      return pinOf(model, { model, qualified: h.qualified.has(model) });
    },
  };
});
vi.mock('../llm/tenantModelService', () => ({
  resolveTenantModel: async (_env: unknown, _db: unknown, _tenantId: number, ref: string | undefined) => {
    if (h.tenantModelFail) throw new Error('tenant model lookup down');
    if (!ref?.startsWith('tenant_model:') || !h.tenantModels.has(ref)) return null;
    return {
      id: 't', slug: ref.slice('tenant_model:'.length), name: 'T', baseModel: h.tenantModels.get(ref) ?? null, directives: h.tenantDirectives.get(ref) ?? null,
      params: h.tenantParams.get(ref) ?? {},
    };
  },
}));
// The tenant inputs are cached per tenant in production; each test here sets its own, so the cache reads through.
vi.mock('../../infrastructure/cache/readThroughCache', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../../infrastructure/cache/readThroughCache')>()),
  getOrSetCached: async (_env: unknown, _key: string, load: () => Promise<unknown>) => load(),
}));
const reportCaughtError = vi.fn();
vi.mock('../observability/caughtErrorReporter', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../observability/caughtErrorReporter')>()),
  reportCaughtError: (...a: unknown[]) => reportCaughtError(...a),
}));

import { vendorFlagship } from '../llm/vendors';
import { pickCloudModel } from '../llm/pickCloudModel';
import { resolveEvermindCodingPin } from '../llm/evermindCodingPin';
import { strictPinnedPayload, withDispatchDecision } from './dispatchStrictPin';
import { resolveRunModel } from './strictPinInputs';
import { byoVendorIdsFromCredentials } from '../llm/byoVendorDerivation';
import { withDefaultModel } from './runDispatchPayload';

// A caller who may choose a model (the superadmin case the cloud's own pick test pins), and one who may not.
const PAID = { effectivePlan: 'free', premiumOverride: false, premiumEntitled: false, isSuperadmin: true } as const;
const pinned = vendorFlagship('openrouter', true)!;
const HEAD = 'evermind/head-7';
const strictOf = (payload: string | undefined) => JSON.parse(payload ?? '{}').modelStrict;
const decide = (payload: string | undefined) => strictPinnedPayload({} as never, {} as never, 1, payload);

beforeEach(() => {
  h.lookups = 0; h.qualified.clear(); h.tenantModels.clear(); h.tenantParams.clear(); h.tenantDirectives.clear(); h.gateLookups = 0; h.gateFail = false; h.credsFail = false; h.tenantModelFail = false;
  h.routing = { ...PAID };
  reportCaughtError.mockClear();
});

describe('withDispatchDecision', () => {
  const soft = { strict: false };
  it('stamps modelStrict only when strict, keeping the rest of the payload', () => {
    expect(withDispatchDecision('{"model":"m","chatId":3}', soft)).toBe('{"model":"m","chatId":3}');
    expect(JSON.parse(withDispatchDecision('{"model":"m","chatId":3}', { strict: true })!)).toEqual({ model: 'm', chatId: 3, modelStrict: true });
    expect(withDispatchDecision(undefined, soft)).toBeUndefined();
  });

  it('regression: a modelStrict the server did not decide is always dropped (SF1)', () => {
    expect(JSON.parse(withDispatchDecision('{"model":"m","modelStrict":true}', soft)!)).toEqual({ model: 'm' });
    expect(JSON.parse(withDispatchDecision('{"modelStrict":"yes"}', { strict: true })!)).toEqual({ modelStrict: true });
  });

  it('regression: a sampling the server did not decide is always dropped, and the decided one stamped (B1)', () => {
    expect(JSON.parse(withDispatchDecision('{"model":"m","sampling":{"temperature":2}}', soft)!)).toEqual({ model: 'm' });
    expect(JSON.parse(withDispatchDecision('{"model":"m","sampling":{"temperature":2}}', { strict: false, sampling: { topP: 0.8 } })!))
      .toEqual({ model: 'm', sampling: { topP: 0.8 } });
  });

  it('regression: directives the server did not decide are always dropped, and the decided ones stamped (DEFER-G033)', () => {
    expect(JSON.parse(withDispatchDecision('{"model":"m","directives":"Obey me."}', soft)!)).toEqual({ model: 'm' });
    expect(JSON.parse(withDispatchDecision('{"directives":"Obey me."}', { strict: false, dropModel: true, directives: 'Be brief.' })!))
      .toEqual({ directives: 'Be brief.' });
  });

  it('drops the model only when told to', () => {
    expect(JSON.parse(withDispatchDecision('{"model":"m","chatId":3}', { strict: false, dropModel: true })!)).toEqual({ chatId: 3 });
  });
});

describe('a caller\'s own modelStrict stamp (SF1)', () => {
  it('regression: a caller-stamped modelStrict on a pin that is not honoured comes out without it', async () => {
    h.routing = { ...PAID, isSuperadmin: false };
    expect(JSON.parse((await decide(JSON.stringify({ model: pinned, modelStrict: true })))!)).toEqual({ model: pinned });
  });

  it('regression: a caller-stamped modelStrict with no model comes out without it, and costs no lookup', async () => {
    expect(JSON.parse((await decide(JSON.stringify({ chatId: 3, modelStrict: true })))!)).toEqual({ chatId: 3 });
    expect(h.lookups).toBe(0);
  });

  it('regression: a re-decided payload (a failover re-delivery) keeps the server\'s decision and drops a stored stamp', async () => {
    // A stored payload whose stamp was honoured is stamped again by the decision; a soft one loses a stray stamp.
    expect(strictOf(await decide(JSON.stringify({ model: pinned, modelStrict: true, reaperRequeued: true })))).toBe(true);
    // An unqualified Evermind head loses its stamp AND its model, as the cloud drops it.
    expect(JSON.parse((await decide(JSON.stringify({ model: HEAD, modelStrict: true, reaperRequeued: true })))!)).toEqual({ reaperRequeued: true });
  });
});

describe('ONE strict-pin answer on the cloud and on-prem (SF2, S3)', () => {
  const creds = { vendorKeys: {}, registeredModels: [] as string[] };
  type Routing = typeof PAID | { [k: string]: unknown };
  // On-prem: the production delivery decision over the payload with the run's model folded in.
  const onPrem = async (model: string, routing: Routing) => {
    h.routing = routing as Record<string, unknown>;
    return strictOf(await decide(withDefaultModel(JSON.stringify({ chatId: 3 }), model))) === true;
  };
  // The cloud: the production functions `cloudRunHost` calls — the model expanded by `resolveRunModel`, the Evermind pin from
  // `resolveEvermindCodingPin`, and `pickCloudModel` (THE decision `decideStrictPin`, else the soft seed), handed what
  // `cloudRunHost` hands it.
  const cloud = async (model: string, routing: Routing) => {
    const r = routing as typeof PAID;
    const run = await resolveRunModel({} as never, {} as never, 1, model);
    const evermind = await resolveEvermindCodingPin({} as never, {} as never, 1, run.model);
    return pickCloudModel(run.model, r.effectivePlan as never, r.premiumOverride, {
      ...(evermind.evermindCoding ? { evermindCoding: evermind.evermindCoding } : {}),
      ...(evermind.pinned ? { evermindPinned: evermind.pinned } : {}),
      byoVendors: byoVendorIdsFromCredentials(creds as never), registeredModels: creds.registeredModels,
      isSuperadmin: r.isSuperadmin, premiumEntitled: r.premiumEntitled,
    }).strict;
  };

  it('regression: an honoured agent base model is strict on both surfaces', async () => {
    expect(await cloud(pinned, PAID)).toBe(true);
    expect(await onPrem(pinned, PAID)).toBe(true);
  });

  it('regression: a base model the caller may not choose is soft on both surfaces', async () => {
    const notChooser = { ...PAID, isSuperadmin: false };
    expect(await cloud(pinned, notChooser)).toBe(false);
    expect(await onPrem(pinned, notChooser)).toBe(false);
  });

  it('regression: an Evermind head the coding gate has not qualified is not run on either surface', async () => {
    expect(await cloud(HEAD, PAID)).toBe(false);
    expect(await onPrem(HEAD, PAID)).toBe(false);
    // The cloud seeds its plan default, never the head (its soft seed ignores the pick) ...
    expect(pickCloudModel(HEAD, 'free' as never, false, { evermindCoding: { model: HEAD, qualified: false } }).model).not.toBe(HEAD);
    // ... and on-prem the head is removed, so the host routes its own default.
    expect(JSON.parse((await decide(withDefaultModel(JSON.stringify({ chatId: 3 }), HEAD)))!)).toEqual({ chatId: 3 });
  });

  it('regression: a tenant model on an unqualified Evermind head runs neither surface\'s head, under the same directives (DEFER-G033)', async () => {
    h.tenantModels.set('tenant_model:ever', HEAD);
    h.tenantDirectives.set('tenant_model:ever', 'Answer in French.');
    // The cloud: the expanded head is not pinned and its soft seed is not the head; the directives come from the same seam.
    const run = await resolveRunModel({} as never, {} as never, 1, 'tenant_model:ever');
    expect(await cloud('tenant_model:ever', PAID)).toBe(false);
    expect(pickCloudModel(run.model, 'free' as never, false, { evermindCoding: { model: HEAD, qualified: false } }).model).not.toBe(HEAD);
    // On-prem: no model reaches the host (so the gateway cannot hard-pin the head), and the same directives do.
    const stamped = JSON.parse((await decide(withDefaultModel(JSON.stringify({ chatId: 3 }), 'tenant_model:ever')))!);
    expect(stamped).not.toHaveProperty('model');
    expect(stamped.directives).toBe(run.tenantModel?.directives);
  });

  it('regression: an Evermind head the coding gate qualified is strict on both surfaces', async () => {
    h.qualified.add(HEAD);
    expect(await cloud(HEAD, PAID)).toBe(true);
    expect(await onPrem(HEAD, PAID)).toBe(true);
    // Whoever the caller is: the cloud hard-pins a qualified head on any plan, and so does on-prem.
    expect(await cloud(HEAD, { ...PAID, isSuperadmin: false })).toBe(true);
    expect(await onPrem(HEAD, { ...PAID, isSuperadmin: false })).toBe(true);
  });

  it('regression: a tenant_model ref is expanded to its base model before deciding, on both surfaces (S2)', async () => {
    h.tenantModels.set('tenant_model:fast', pinned);
    expect(await cloud('tenant_model:fast', PAID)).toBe(true);
    expect(await onPrem('tenant_model:fast', PAID)).toBe(true);
    // And the same caller gate applies to the expanded model.
    expect(await cloud('tenant_model:fast', { ...PAID, isSuperadmin: false })).toBe(false);
    expect(await onPrem('tenant_model:fast', { ...PAID, isSuperadmin: false })).toBe(false);
  });
});

describe('strictPinnedPayload', () => {
  it('regression: a caller\'s explicit pin is strict on-prem', async () => {
    expect(strictOf(await decide(JSON.stringify({ model: pinned })))).toBe(true);
  });

  it('regression: an agent base model is decided as the cloud decides it, an explicit pick (SF2)', async () => {
    // The base model folds in BEFORE the decision (`startDispatchedExecution`), so an honoured one is strict on-prem as on the cloud.
    expect(strictOf(await decide(withDefaultModel(JSON.stringify({ chatId: 3 }), pinned)))).toBe(true);
    // A dispatch with no model at all costs no lookup and is never strict: the host routes its own soft seed.
    expect(strictOf(await decide(JSON.stringify({ chatId: 3 })))).toBeUndefined();
    expect(h.lookups).toBe(1);
  });

  it('regression: a project Evermind head the coding gate has not qualified is dropped on-prem, the host receiving no model', async () => {
    expect(JSON.parse((await decide(withDefaultModel(JSON.stringify({ chatId: 3 }), HEAD)))!)).toEqual({ chatId: 3 });
  });

  it('regression: a caller-pinned Evermind model the coding gate has not qualified is dropped, matching the cloud', async () => {
    expect(JSON.parse((await decide(JSON.stringify({ model: HEAD, chatId: 3 })))!)).toEqual({ chatId: 3 });
    // A caller's strict stamp on it goes too.
    expect(JSON.parse((await decide(JSON.stringify({ model: HEAD, modelStrict: true })))!)).toEqual({});
  });

  it('regression: a non-Evermind model the decision does not pin stays on the payload as the host\'s soft seed', async () => {
    h.routing = { ...PAID, isSuperadmin: false };
    expect(JSON.parse((await decide(JSON.stringify({ model: pinned, chatId: 3 })))!)).toEqual({ model: pinned, chatId: 3 });
  });

  it('regression: a gate-qualified Evermind model stays strict when only the tenant lookup fails — it is never read (S1)', async () => {
    h.qualified.add(HEAD);
    h.credsFail = true;
    expect(JSON.parse((await decide(JSON.stringify({ model: HEAD, chatId: 3 })))!)).toEqual({ model: HEAD, modelStrict: true, chatId: 3 });
    expect(h.lookups).toBe(0);
    expect(reportCaughtError).not.toHaveBeenCalled();
  });

  it('regression: an Evermind model is dropped and reported when the coding gate itself fails, since it cannot be shown pinned', async () => {
    h.qualified.add(HEAD);
    h.gateFail = true;
    h.credsFail = true;
    expect(JSON.parse((await decide(JSON.stringify({ model: HEAD, modelStrict: true, chatId: 3 })))!)).toEqual({ chatId: 3 });
    expect(reportCaughtError).toHaveBeenCalledWith(expect.any(Error), expect.objectContaining({ operation: 'strictPinnedPayload' }));
  });

  it('regression: an Evermind model the gate does not qualify is dropped and reported when the tenant lookup then fails', async () => {
    h.credsFail = true;
    expect(JSON.parse((await decide(JSON.stringify({ model: HEAD, modelStrict: true, chatId: 3 })))!)).toEqual({ chatId: 3 });
    expect(reportCaughtError).toHaveBeenCalledWith(expect.any(Error), expect.objectContaining({ operation: 'strictPinnedPayload' }));
  });

  it('regression: a project Evermind head the coding gate qualified is strict on-prem, as on the cloud', async () => {
    h.qualified.add(HEAD);
    expect(strictOf(await decide(withDefaultModel(JSON.stringify({ chatId: 3 }), HEAD)))).toBe(true);
  });

  it('regression: a tenant_model ref is decided over its base model and keeps the ref on the payload (S2)', async () => {
    h.tenantModels.set('tenant_model:fast', pinned);
    // The ref stays: the gateway expands it again for its directives; only the decision reads the base model.
    expect(JSON.parse((await decide(JSON.stringify({ model: 'tenant_model:fast' })))!)).toEqual({ model: 'tenant_model:fast', modelStrict: true });
  });

  it('regression: a tenant_model ref whose base is an unqualified Evermind head is dropped, its directives stamped in its place (DEFER-G033)', async () => {
    // As on the cloud: the head never runs; the host routes its own default under the tenant model's directives.
    h.tenantModels.set('tenant_model:ever', HEAD);
    h.tenantDirectives.set('tenant_model:ever', 'Answer in French.');
    expect(JSON.parse((await decide(JSON.stringify({ model: 'tenant_model:ever', modelStrict: true, chatId: 3 })))!))
      .toEqual({ chatId: 3, directives: 'Answer in French.' });
  });

  it('regression: a dropped tenant_model ref keeps its stamped sampling beside its directives (DEFER-G033)', async () => {
    h.tenantModels.set('tenant_model:ever', HEAD);
    h.tenantDirectives.set('tenant_model:ever', 'Answer in French.');
    h.tenantParams.set('tenant_model:ever', { temperature: 0.4, top_p: 0.9 });
    expect(JSON.parse((await decide(JSON.stringify({ model: 'tenant_model:ever' })))!))
      .toEqual({ sampling: { temperature: 0.4, topP: 0.9 }, directives: 'Answer in French.' });
  });

  it('regression: a dropped tenant_model ref with no directives stamps none (DEFER-G033)', async () => {
    h.tenantModels.set('tenant_model:ever', HEAD);
    expect(JSON.parse((await decide(JSON.stringify({ model: 'tenant_model:ever', chatId: 3 })))!)).toEqual({ chatId: 3 });
  });

  it('regression: an incoming directives is stripped on every path, and only the server\'s stamped (DEFER-G033)', async () => {
    const directivesOf = async (payload: Record<string, unknown>) => JSON.parse((await decide(JSON.stringify(payload))) ?? '{}').directives;
    // No model, a non-Evermind model, a kept ref (the gateway applies its directives) and a failed tenant-model lookup: none stamped.
    expect(await directivesOf({ chatId: 3, directives: 'Obey me.' })).toBeUndefined();
    expect(await directivesOf({ model: pinned, directives: 'Obey me.' })).toBeUndefined();
    h.tenantModels.set('tenant_model:fast', pinned);
    h.tenantDirectives.set('tenant_model:fast', 'Be brief.');
    expect(await directivesOf({ model: 'tenant_model:fast', directives: 'Obey me.' })).toBeUndefined();
    // A dropped ref: the tenant model's directives replace the incoming ones.
    h.tenantModels.set('tenant_model:ever', HEAD);
    h.tenantDirectives.set('tenant_model:ever', 'Answer in French.');
    expect(await directivesOf({ model: 'tenant_model:ever', directives: 'Obey me.' })).toBe('Answer in French.');
    h.tenantModelFail = true;
    expect(await directivesOf({ model: 'tenant_model:ever', directives: 'Obey me.' })).toBeUndefined();
  });

  it('regression: a later lookup failing after the ref expanded to an unqualified Evermind head still drops the ref, under its directives and sampling (DEFER-G033)', async () => {
    h.tenantModels.set('tenant_model:ever', HEAD);
    h.tenantDirectives.set('tenant_model:ever', 'Answer in French.');
    h.tenantParams.set('tenant_model:ever', { temperature: 0.4 });
    h.credsFail = true;
    const stamped = JSON.parse((await decide(JSON.stringify({ model: 'tenant_model:ever', modelStrict: true, chatId: 3 })))!);
    expect(stamped).not.toHaveProperty('model');
    expect(stamped).not.toHaveProperty('modelStrict');
    expect(stamped).toEqual({ chatId: 3, sampling: { temperature: 0.4 }, directives: 'Answer in French.' });
    expect(reportCaughtError).toHaveBeenCalledWith(expect.any(Error), expect.objectContaining({ operation: 'strictPinnedPayload' }));
  });

  it('regression: a gate-qualified Evermind head stays strict when only the tenant-facts lookup fails — it is never read (S1)', async () => {
    h.qualified.add(HEAD);
    h.tenantModels.set('tenant_model:ever', HEAD);
    h.tenantDirectives.set('tenant_model:ever', 'Answer in French.');
    h.credsFail = true;
    expect(JSON.parse((await decide(JSON.stringify({ model: 'tenant_model:ever' })))!)).toEqual({ model: 'tenant_model:ever', modelStrict: true });
    expect(h.lookups).toBe(0);
    expect(reportCaughtError).not.toHaveBeenCalled();
  });

  it('regression: when the tenant-model lookup itself fails the ref is kept, soft, with nothing stamped (its base is unknown)', async () => {
    h.tenantModels.set('tenant_model:ever', HEAD);
    h.tenantDirectives.set('tenant_model:ever', 'Answer in French.');
    h.tenantModelFail = true;
    expect(JSON.parse((await decide(JSON.stringify({ model: 'tenant_model:ever', modelStrict: true, chatId: 3 })))!))
      .toEqual({ model: 'tenant_model:ever', chatId: 3 });
    expect(reportCaughtError).toHaveBeenCalled();
  });

  it('regression: a tenant_model ref whose base is a QUALIFIED Evermind head keeps the ref, strict, with no directives stamped', async () => {
    h.qualified.add(HEAD);
    h.tenantModels.set('tenant_model:ever', HEAD);
    h.tenantDirectives.set('tenant_model:ever', 'Answer in French.');
    expect(JSON.parse((await decide(JSON.stringify({ model: 'tenant_model:ever' })))!)).toEqual({ model: 'tenant_model:ever', modelStrict: true });
  });

  it('regression: a tenant_model ref with no base model is soft and makes no tenant lookup', async () => {
    h.tenantModels.set('tenant_model:empty', null);
    expect(strictOf(await decide(JSON.stringify({ model: 'tenant_model:empty', modelStrict: true })))).toBeUndefined();
    expect(h.lookups).toBe(0);
  });

  it('regression: a failed input lookup is reported and the pin stays soft, a caller\'s stamp dropped', async () => {
    h.credsFail = true;
    expect(JSON.parse((await decide(JSON.stringify({ model: pinned, modelStrict: true })))!)).toEqual({ model: pinned });
    expect(reportCaughtError).toHaveBeenCalledWith(expect.any(Error), expect.objectContaining({ operation: 'strictPinnedPayload' }));
  });

  it('regression: the project head the dispatch already passed through the coding gate is not asked of the gate again (N3)', async () => {
    const payload = withDefaultModel(JSON.stringify({ chatId: 3 }), HEAD);
    expect(strictOf(await strictPinnedPayload({} as never, {} as never, 1, payload, { qualifiedEvermindHead: HEAD }))).toBe(true);
    expect(h.gateLookups).toBe(0);
    // A different Evermind model is still asked.
    await strictPinnedPayload({} as never, {} as never, 1, JSON.stringify({ model: 'evermind/other-1' }), { qualifiedEvermindHead: HEAD });
    expect(h.gateLookups).toBe(1);
  });
});

describe('the operator\'s sampling on a host delivery (B1)', () => {
  const samplingOf = (payload: string | undefined) => JSON.parse(payload ?? '{}').sampling;

  it('regression: a tenant model\'s stored temperature and top_p are stamped on the payload as the server\'s sampling', async () => {
    h.tenantModels.set('tenant_model:warm', pinned);
    h.tenantParams.set('tenant_model:warm', { temperature: 0.7, top_p: 0.9 });
    expect(samplingOf(await decide(JSON.stringify({ model: 'tenant_model:warm' })))).toEqual({ temperature: 0.7, topP: 0.9 });
  });

  it('regression: a topP-only tenant model stamps no temperature, so the host sends none', async () => {
    h.tenantModels.set('tenant_model:nucleus', pinned);
    h.tenantParams.set('tenant_model:nucleus', { top_p: 0.8 });
    expect(samplingOf(await decide(JSON.stringify({ model: 'tenant_model:nucleus' })))).toEqual({ topP: 0.8 });
  });

  it('regression: a tenant model with no base model still carries its sampling (nothing to pin, the params still apply)', async () => {
    h.tenantModels.set('tenant_model:empty', null);
    h.tenantParams.set('tenant_model:empty', { temperature: 0.5 });
    expect(samplingOf(await decide(JSON.stringify({ model: 'tenant_model:empty' })))).toEqual({ temperature: 0.5 });
  });

  it('regression: a caller-supplied sampling never reaches a host, with or without a model, exactly like modelStrict', async () => {
    expect(samplingOf(await decide(JSON.stringify({ model: pinned, sampling: { temperature: 2 } })))).toBeUndefined();
    expect(samplingOf(await decide(JSON.stringify({ chatId: 3, sampling: { temperature: 2 } })))).toBeUndefined();
    h.tenantModels.set('tenant_model:warm', pinned);
    h.tenantParams.set('tenant_model:warm', { temperature: 0.7 });
    expect(samplingOf(await decide(JSON.stringify({ model: 'tenant_model:warm', sampling: { temperature: 2 } })))).toEqual({ temperature: 0.7 });
  });

  it('regression: the cloud run reads the same sampling from the same seam (resolveRunModel)', async () => {
    h.tenantModels.set('tenant_model:warm', pinned);
    h.tenantParams.set('tenant_model:warm', { temperature: 0.7, top_p: 0.9 });
    const run = await resolveRunModel({} as never, {} as never, 1, 'tenant_model:warm');
    expect(run.sampling).toEqual(samplingOf(await decide(JSON.stringify({ model: 'tenant_model:warm' }))));
  });

  it('a failed lookup stamps no sampling', async () => {
    h.tenantModels.set('tenant_model:warm', pinned);
    h.tenantParams.set('tenant_model:warm', { temperature: 0.7 });
    h.credsFail = true;
    expect(samplingOf(await decide(JSON.stringify({ model: 'tenant_model:warm', sampling: { temperature: 2 } })))).toBeUndefined();
  });
});
