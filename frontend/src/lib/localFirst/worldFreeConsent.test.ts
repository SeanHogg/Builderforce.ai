import { beforeEach, expect, it, vi } from 'vitest';
import {
  reportWorldFreeHandoff, saveWorldAutoPreference, subscribeWorldHandoff, worldAutoPreference,
  worldConsentScope, worldFreeConsent,
} from './worldFreeConsent';

const state = vi.hoisted(() => ({
  token: '', mode: 'hybrid', gatewayInference: true, writable: true, storage: new Map<string, string>(),
}));
vi.mock('../auth', () => ({ getStoredTenantToken: () => state.token }));
vi.mock('./webInferenceMode', () => ({ readStoredInferenceMode: () => state.mode }));
vi.mock('./webRequestGate', () => ({ webInferencePolicyFor: () => ({ snapshot: state }) }));
vi.mock('../storage', () => ({
  readLocal: (key: string) => state.storage.get(key) ?? null,
  writeLocal(key: string, value: string) {
    if (state.writable) state.storage.set(key, value);
    return state.writable;
  },
}));

const token = (tid: string, sub: string, exp = 4_000_000_000) => `header.${btoa(JSON.stringify({ tid, sub, exp }))}.signature`;
beforeEach(() => {
  state.storage.clear();
  Object.assign(state, { token: token('a', 'u'), mode: 'hybrid', gatewayInference: true, writable: true });
});

it('regression: Free consent stays with one user, tenant and project across token renewal', () => {
  const scope = worldConsentScope(1)!;
  expect(worldFreeConsent(1)).toBe(false);
  expect(saveWorldAutoPreference(1, scope, 'free')).toBe(true);
  state.token = token('a', 'u', 4_000_000_001);
  expect(worldFreeConsent(1)).toBe(true);
  expect(worldFreeConsent(2)).toBe(false);
  for (const value of [token('b', 'u'), token('a', 'v'), token('a', 'u', 1), 'invalid', '']) {
    state.token = value;
    expect(worldFreeConsent(1)).toBe(false);
    expect(saveWorldAutoPreference(1, scope, 'free')).toBe(false);
  }
});

it('regression: local, specific and disabled gateway policy override saved permission', () => {
  const scope = worldConsentScope(1)!;
  saveWorldAutoPreference(1, scope, 'free');
  for (state.mode of ['local-only', 'specific', '']) expect(worldFreeConsent(1)).toBe(false);
  state.mode = 'hybrid';
  state.gatewayInference = false;
  expect(worldFreeConsent(1)).toBe(false);
  expect(saveWorldAutoPreference(1, scope, 'device')).toBe(true);
  state.gatewayInference = true;
  expect(worldAutoPreference(1)).toBe('device');
  expect(worldFreeConsent(1)).toBe(false);
});

it('regression: invalid scopes, corrupted state and storage failure cannot grant Free routing', () => {
  for (const id of [null, 0, -1, NaN, 1.5]) expect(worldConsentScope(id)).toBeNull();
  const scope = worldConsentScope(1)!;
  state.storage.set(scope, 'true');
  state.writable = false;
  expect(saveWorldAutoPreference(1, scope, 'free')).toBe(false);
  expect(worldFreeConsent(1)).toBe(false);
});

it('reports a scoped handoff reason and releases listeners', () => {
  const listener = vi.fn();
  const stop = subscribeWorldHandoff(listener);
  reportWorldFreeHandoff(1, 'workload');
  stop();
  reportWorldFreeHandoff(1, 'local-failure');
  expect(listener).toHaveBeenCalledExactlyOnceWith(worldConsentScope(1), 'workload');
});
