// @vitest-environment jsdom
import { renderHook, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const nav = vi.hoisted(() => ({ query: '', replace: vi.fn() }));
vi.mock('next/navigation', () => ({
  useRouter: () => ({ replace: nav.replace }),
  usePathname: () => '/spawn/account',
  useSearchParams: () => new URLSearchParams(nav.query),
}));

import { ApiRequestError } from '@/lib/apiClient';
import { spawnErrorKey, useSpawnCheckoutReturn } from './useSpawnCheckoutReturn';

function refusal(code: string): ApiRequestError {
  const error = Object.create(ApiRequestError.prototype) as ApiRequestError;
  Object.assign(error, { code });
  return error;
}

describe('spawnErrorKey', () => {
  it('regression: the Spawn wallet refusal is insufficient_credits, and the retired insufficient_tokens is generic', () => {
    expect(spawnErrorKey(refusal('insufficient_credits'))).toBe('insufficient_credits');
    expect(spawnErrorKey(refusal('insufficient_tokens'))).toBe('generic');
  });
});

describe('useSpawnCheckoutReturn', () => {
  beforeEach(() => { nav.replace.mockReset(); });

  it('regression: a returned pack checkout announces creditsAdded (credits, not tokens) and clears its parameter', async () => {
    nav.query = 'tokens=cs_1&t=abc';
    const settle = { joined: vi.fn(), tokens: vi.fn(async () => ({})) };
    const done = vi.fn();
    renderHook(() => useSpawnCheckoutReturn(true, settle, done));
    await waitFor(() => expect(done).toHaveBeenCalledWith({ notice: 'creditsAdded', errorKey: null }));
    expect(settle.tokens).toHaveBeenCalledWith('cs_1');
    expect(nav.replace).toHaveBeenCalledWith('/spawn/account?t=abc');
  });
});
