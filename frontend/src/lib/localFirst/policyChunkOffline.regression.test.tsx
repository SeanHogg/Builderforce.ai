// @vitest-environment jsdom
/**
 * A board opened with no network: the platform policy's chunk was never downloaded. The auth provider and an allowed API
 * request run on every page, so neither may import it (its failed import went unhandled and triggered chunk recovery).
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, render } from '@testing-library/react';

const policyLoads = vi.hoisted(() => ({ count: 0 }));
vi.mock('./platformPolicy', () => {
  policyLoads.count += 1;
  throw Object.assign(new Error('Loading chunk 43736 failed.'), { name: 'ChunkLoadError' });
});
// The setup file replaces `useAuth`; this is about the provider itself.
vi.mock('@/lib/AuthContext', async (importOriginal) => await importOriginal<typeof import('@/lib/AuthContext')>());

import { AuthProvider } from '@/lib/AuthContext';
import { apiRequest } from '../apiClient';
import { webPlatformRequestAccount } from './webRequestAccount';
import { bindWebSessionChange, subscribeWebInferenceMode, writeStoredInferenceMode } from './webInferenceMode';

describe('regression: nothing every page runs waits for the platform policy chunk', () => {
  beforeEach(() => {
    localStorage.clear();
    policyLoads.count = 0;
  });
  afterEach(() => {
    cleanup();
    vi.unstubAllGlobals();
  });

  it('the auth provider tells the mode\'s listeners, then the booted policy, without importing it', async () => {
    const listener = vi.fn();
    const stop = subscribeWebInferenceMode(listener);
    await act(async () => { render(<AuthProvider><p>board</p></AuthProvider>); });
    expect(listener).toHaveBeenCalled();
    stop();
    cleanup();

    const apply = vi.fn();
    bindWebSessionChange(apply);
    await act(async () => { render(<AuthProvider><p>board</p></AuthProvider>); });
    expect(apply).toHaveBeenCalled();
    expect(policyLoads.count).toBe(0);
  });

  it('an allowed API request is sent without it', async () => {
    writeStoredInferenceMode('hybrid');
    const fetchMock = vi.fn(async () => new Response('{"ok":true}', { status: 200, headers: { 'content-type': 'application/json' } }));
    vi.stubGlobal('fetch', fetchMock);
    expect(await apiRequest('/api/projects')).toEqual({ ok: true });
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(policyLoads.count).toBe(0);
  });

  it('a refused API request is PlatformAccessDenied, never a chunk failure, and never leaves', async () => {
    writeStoredInferenceMode('local-only');
    const fetchMock = vi.fn();
    vi.stubGlobal('fetch', fetchMock);
    const { blocked } = webPlatformRequestAccount();
    await expect(apiRequest('/api/brain/stream', { method: 'POST' })).rejects.toMatchObject({ name: 'PlatformAccessDenied' });
    expect(fetchMock).not.toHaveBeenCalled();
    expect(policyLoads.count).toBe(0);
    expect(webPlatformRequestAccount().blocked).toBe(blocked + 1);
  });
});
