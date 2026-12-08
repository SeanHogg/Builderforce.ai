/**
 * The gateway's pool-key gate helpers: which OpenRouter key serves a tier, whether the proxy can
 * serve a request at all (pool key OR tenant self-funding), and which `routingMode` is accepted.
 */
import { describe, expect, it } from 'vitest';
import { openRouterPoolKey, proxyCanServe, requestedRoutingMode } from './gatewayCompletionProxy';

describe('openRouterPoolKey', () => {
  it('a pro tier prefers the Pro key and falls back to the shared one', () => {
    expect(openRouterPoolKey({ OPENROUTER_API_KEY: 'shared', OPENROUTER_API_KEY_PRO: 'pro' }, true)).toBe('pro');
    expect(openRouterPoolKey({ OPENROUTER_API_KEY: 'shared' }, true)).toBe('shared');
  });

  it('a non-pro tier only ever uses the shared key', () => {
    expect(openRouterPoolKey({ OPENROUTER_API_KEY: 'shared', OPENROUTER_API_KEY_PRO: 'pro' }, false)).toBe('shared');
    expect(openRouterPoolKey({ OPENROUTER_API_KEY_PRO: 'pro' }, false)).toBeUndefined();
  });
});

describe('proxyCanServe', () => {
  it('regression: serves when the tier has a pool key even if the tenant funds nothing', () => {
    expect(proxyCanServe({ OPENROUTER_API_KEY: 'k' }, false, {})).toBe(true);
  });

  it('regression: serves a tenant on their own credential with no pool key configured', () => {
    expect(proxyCanServe({}, false, { vendorKeys: { kimi: 'sk-kimi' } as never })).toBe(true);
    expect(proxyCanServe({}, true, { openRouterConnections: [{ hasKey: true }] })).toBe(true);
  });

  it('refuses (the "proxy not configured" 503) when neither the pool nor the tenant can fund the call', () => {
    expect(proxyCanServe({}, false, {})).toBe(false);
    expect(proxyCanServe({ OPENROUTER_API_KEY_PRO: 'pro' }, false, { openRouterConnections: [{ hasKey: false }] })).toBe(false);
  });
});

describe('requestedRoutingMode', () => {
  it('accepts exactly auto and byo_pool', () => {
    expect(requestedRoutingMode('auto')).toBe('auto');
    expect(requestedRoutingMode('byo_pool')).toBe('byo_pool');
  });

  it('answers undefined for anything else', () => {
    expect(requestedRoutingMode('premium')).toBeUndefined();
    expect(requestedRoutingMode(undefined)).toBeUndefined();
    expect(requestedRoutingMode(null)).toBeUndefined();
    expect(requestedRoutingMode(1)).toBeUndefined();
  });
});
