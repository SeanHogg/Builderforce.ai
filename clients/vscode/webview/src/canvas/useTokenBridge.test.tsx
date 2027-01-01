// @vitest-environment jsdom
import { useEffect } from 'react';
import { afterEach, expect, it, vi } from 'vitest';
import { act, cleanup, render } from '../visualization/reactHarness.test-util';

const bridge = vi.hoisted(() => ({ token: null as string | null, changed: new Set<() => void>(), refresh: vi.fn(async () => undefined) }));
vi.mock('../bridge/vscodeBridge', () => ({
  getToken: () => bridge.token, refreshToken: bridge.refresh,
  onTokenChange: (run: () => void) => { bridge.changed.add(run); return () => { bridge.changed.delete(run); }; },
}));

import { getStoredTenantToken, setEmbedAuth } from '@/lib/auth';
import { useTokenBridge } from './useTokenBridge';

const issue = (token: string | null) => act(() => { bridge.token = token; for (const run of bridge.changed) run(); });

afterEach(() => { cleanup(); setEmbedAuth(null); });

it('regression: the web API client has the token before a child\'s first request, after a re-mint, and not after sign-out', () => {
  bridge.token = 'first';
  const seen: (string | null)[] = [];
  function Child() { useEffect(() => { seen.push(getStoredTenantToken()); }, []); return null; }
  function Screen() { useTokenBridge(); return <Child />; }
  render(<Screen />);
  expect(seen).toEqual(['first']);
  issue('second');
  expect(getStoredTenantToken()).toBe('second');
  issue(null);
  expect(getStoredTenantToken()).toBeNull();
});

it('regression: a token for another workspace than the host\'s is not handed over, the one for its own is', () => {
  const token = (tid: number) => `h.${btoa(JSON.stringify({ tid }))}.s`;
  bridge.token = token(7);
  function Screen() { useTokenBridge(7); return null; }
  render(<Screen />);
  expect(getStoredTenantToken()).toBe(token(7));
  issue(token(8));
  expect(getStoredTenantToken()).toBeNull();
  issue(token(7));
  expect(getStoredTenantToken()).toBe(token(7));
});

it('regression: a token the API refused is asked for again', () => {
  function Screen() { useTokenBridge(); return null; }
  render(<Screen />);
  act(() => { window.dispatchEvent(new CustomEvent('bfembed:unauthorized')); });
  expect(bridge.refresh).toHaveBeenCalledOnce();
});
