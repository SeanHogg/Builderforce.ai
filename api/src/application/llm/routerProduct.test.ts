import { describe, expect, it } from 'vitest';
import {
  ROUTER_CATALOG_ENTRY, ROUTER_MODEL_ID, ROUTER_STATUS_ENTRY, applyRouterRequest, isRouterModel, platformDefaultBaseline,
  readBaselineField, resolveBaselineModel,
} from './routerProduct';
import { allVendorFlagships } from './vendors';

describe('isRouterModel', () => {
  it('matches the public id case-insensitively and nothing else', () => {
    expect(isRouterModel('builderforce/auto')).toBe(true);
    expect(isRouterModel('  Builderforce/Auto ')).toBe(true);
    expect(isRouterModel('openai/gpt-4.1')).toBe(false);
    expect(isRouterModel(undefined)).toBe(false);
  });
});

describe('readBaselineField', () => {
  it('reads a vendor/model slug, null when absent, invalid otherwise', () => {
    expect(readBaselineField({})).toBeNull();
    expect(readBaselineField({ baseline: '' })).toBeNull();
    expect(readBaselineField({ baseline: ' anthropic/claude-sonnet-5.5 ' })).toBe('anthropic/claude-sonnet-5.5');
    expect(readBaselineField({ baseline: 'no-slash' })).toBe('invalid');
    expect(readBaselineField({ baseline: 'a b/c' })).toBe('invalid');
    expect(readBaselineField({ baseline: 5 })).toBe('invalid');
    expect(readBaselineField({ baseline: `x/${'a'.repeat(250)}` })).toBe('invalid');
  });
});

describe('applyRouterRequest', () => {
  it('regression: builderforce/auto drops the model and any strict pin so the router chooses', () => {
    const body: Record<string, unknown> = { model: ROUTER_MODEL_ID, strict: true, baseline: 'openai/gpt-4.1' };
    expect(applyRouterRequest(body)).toEqual({ routerRequested: true, requestedBaseline: 'openai/gpt-4.1' });
    expect(body.model).toBeUndefined();
    expect(body.strict).toBeUndefined();
    expect(body.baseline).toBeUndefined();
    expect(body.modelStrict).toBe(false);
  });

  it('a normal model is untouched; baseline is still gateway-only and removed', () => {
    const body: Record<string, unknown> = { model: 'openai/gpt-4.1', strict: true, baseline: 'openai/gpt-4o' };
    expect(applyRouterRequest(body)).toEqual({ routerRequested: false, requestedBaseline: 'openai/gpt-4o' });
    expect(body.model).toBe('openai/gpt-4.1');
    expect(body.strict).toBe(true);
    expect(body.baseline).toBeUndefined();
  });

  it('an invalid baseline is reported', () => {
    expect(applyRouterRequest({ model: ROUTER_MODEL_ID, baseline: 'nope' })).toEqual({ invalidBaseline: true });
  });
});

describe('resolveBaselineModel', () => {
  it('the request wins, then the key default, then the platform default', () => {
    expect(resolveBaselineModel({ requested: 'a/b', keyDefault: 'c/d', role: undefined })).toBe('a/b');
    expect(resolveBaselineModel({ requested: null, keyDefault: ' c/d ', role: undefined })).toBe('c/d');
    expect(resolveBaselineModel({ requested: null, keyDefault: null, role: undefined })).toBe(platformDefaultBaseline(undefined));
    expect(platformDefaultBaseline('code')).toMatch(/\//);
  });
});

describe('the platform default baseline source', () => {
  it('regression: the vendor catalog keeps an openrouter flagship with both an agentic and a chat model', () => {
    const openrouter = allVendorFlagships().find((entry) => entry.vendor === 'openrouter');
    expect(openrouter?.agentic).toBeTruthy();
    expect(openrouter?.chat).toBeTruthy();
  });
});

describe('the router catalog rows', () => {
  it('are listed under the public id, priced per call (zero token prices)', () => {
    expect(ROUTER_CATALOG_ENTRY.id).toBe(ROUTER_MODEL_ID);
    expect(ROUTER_CATALOG_ENTRY.pricing).toEqual({ prompt: 0, completion: 0 });
    expect(ROUTER_STATUS_ENTRY.id).toBe(ROUTER_MODEL_ID);
    expect(ROUTER_STATUS_ENTRY.router).toBe(true);
  });
});
