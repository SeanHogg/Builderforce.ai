import { describe, expect, it } from 'vitest';
import {
  DEFAULT_FAILOVER_SETTINGS,
  describeFailoverPolicy,
  failoverPickFallback,
  failoverPolicyFor,
  modelFailoverStep,
  parseFailoverSettings,
  resolveFailoverPolicy,
  type FailoverSettings,
} from './failoverPolicy';

const on = (failoverModels: string[] = []): FailoverSettings => ({ autoSelectOnFailover: true, failoverModels });
const off: FailoverSettings = { autoSelectOnFailover: false, failoverModels: ['b/one'] };

describe('parseFailoverSettings', () => {
  it('defaults to off and an empty list for anything unknown', () => {
    expect(parseFailoverSettings(undefined)).toEqual(DEFAULT_FAILOVER_SETTINGS);
    expect(parseFailoverSettings({ autoSelectOnFailover: 'yes', failoverModels: 'x' })).toEqual(DEFAULT_FAILOVER_SETTINGS);
  });
  it('trims, dedupes and bounds the list', () => {
    const many = Array.from({ length: 30 }, (_, i) => `m${i}`);
    const parsed = parseFailoverSettings({ autoSelectOnFailover: true, failoverModels: [' a ', 'a', '', 7, ...many] });
    expect(parsed.autoSelectOnFailover).toBe(true);
    expect(parsed.failoverModels[0]).toBe('a');
    expect(parsed.failoverModels).toHaveLength(10);
  });
});

describe('resolveFailoverPolicy', () => {
  it('free / platform-managed funding fails over inside the gateway pool, silently', () => {
    for (const funding of ['auto', 'plan', 'premium', 'evermind']) {
      expect(resolveFailoverPolicy({ funding, pickedModel: 'x/y', settings: on(['a']) })).toEqual({ mode: 'internal', candidates: [], notify: false });
    }
  });
  it('a BYO pool with more than one account auto-selects across them when the setting is on', () => {
    expect(resolveFailoverPolicy({ funding: 'auto', routingMode: 'byo_pool', byoAccounts: ['a', 'b', 'a'], settings: on() }))
      .toEqual({ mode: 'auto-select', candidates: ['a', 'b'], notify: true });
  });
  it('a BYO pool stops (none) with the setting off or a single account', () => {
    expect(resolveFailoverPolicy({ funding: 'auto', routingMode: 'byo_pool', byoAccounts: ['a', 'b'], settings: off }).mode).toBe('none');
    expect(resolveFailoverPolicy({ funding: 'auto', routingMode: 'byo_pool', byoAccounts: ['a'], settings: on() }).mode).toBe('none');
  });
  it('a picked own-account model uses only the ordered list, never itself, when opted in', () => {
    expect(resolveFailoverPolicy({ funding: 'byo:openrouter', pickedModel: 'or/a', settings: on(['or/a', 'or/b', 'or/c']) }))
      .toEqual({ mode: 'auto-select', candidates: ['or/b', 'or/c'], notify: true });
  });
  it('a picked own-account model stops with no list or the setting off - never a silent other model', () => {
    expect(resolveFailoverPolicy({ funding: 'byo:openrouter', pickedModel: 'or/a', settings: on([]) }).mode).toBe('none');
    expect(resolveFailoverPolicy({ funding: 'byo:openrouter', pickedModel: 'or/a', settings: off }).mode).toBe('none');
    expect(resolveFailoverPolicy({ funding: 'byo:openrouter', pickedModel: 'or/a', settings: on(['or/a']) }).mode).toBe('none');
  });
});

describe('failoverPolicyFor (reuses classifyModelFunding)', () => {
  const surface = { data: [{ id: 'plan/m' }], byo: { models: [{ id: 'or/a', vendor: 'openrouter' }, { id: 'an/b', vendor: 'anthropic' }] } };
  it('classifies the pick from the surface', () => {
    expect(failoverPolicyFor({ model: 'plan/m', surface, settings: on(['or/a']) }).mode).toBe('internal');
    expect(failoverPolicyFor({ model: 'or/a', surface, settings: on(['an/b']) })).toEqual({ mode: 'auto-select', candidates: ['an/b'], notify: true });
    expect(failoverPolicyFor({ model: null, routingMode: 'byo_pool', surface, settings: on() }).candidates).toEqual(['or/a', 'an/b']);
  });
});

describe('failoverPickFallback', () => {
  const internalNext = () => 'gw/next';
  it('none returns no selector; internal keeps the host selector unless strict', () => {
    expect(failoverPickFallback({ mode: 'none', candidates: [], notify: false }, { internalNext })).toBeUndefined();
    expect(failoverPickFallback({ mode: 'internal', candidates: [], notify: false }, { internalNext })).toBe(internalNext);
    expect(failoverPickFallback({ mode: 'internal', candidates: [], notify: false }, { strict: true, internalNext })).toBeUndefined();
  });
  it('auto-select walks the candidates not yet tried', () => {
    const pick = failoverPickFallback({ mode: 'auto-select', candidates: ['a', 'b'], notify: true }, { strict: true, internalNext })!;
    expect(pick([])).toBe('a');
    expect(pick(['a'])).toBe('b');
    expect(pick(['a', 'b'])).toBeUndefined();
  });
});

describe('trace + diagnostics', () => {
  it('records a silent move under the existing model-move label', () => {
    const step = modelFailoverStep({ from: 'plan/m', reason: 'HTTP 503' });
    expect(step.label).toBe('loop.model_failover');
    expect(step.result).toContain('plan/m');
  });
  it('states the policy and the failovers taken', () => {
    expect(describeFailoverPolicy(null, 2)).toBeNull();
    expect(describeFailoverPolicy({ mode: 'none', candidates: [], notify: false }, 0)).toContain('failovers taken: 0');
    expect(describeFailoverPolicy({ mode: 'auto-select', candidates: ['a'], notify: true }, 1)).toContain('auto-select over 1');
  });
});

it('applies account order to pool retries only and holds the first vendor when rotation is disabled', () => {
  const settings = parseFailoverSettings({ ...on(), byoVendors: ['xai', 'bad/id', 'xai', 'openai'] });
  const surface = { byo: { models: ['openai', 'kimi-code', 'xai'].map((vendor) => ({ id: vendor + '/one', vendor })) } };
  const pool = { routingMode: 'byo_pool', model: null, surface, settings };
  expect(failoverPolicyFor(pool).candidates).toEqual(['xai/one', 'openai/one']);
  expect(failoverPolicyFor({ ...pool, settings: { ...settings, autoSelectOnFailover: false } }).byoVendors).toEqual(['xai']);
  expect(failoverPolicyFor({ ...pool, routingMode: 'auto' }).byoVendors).toBeUndefined();
});
