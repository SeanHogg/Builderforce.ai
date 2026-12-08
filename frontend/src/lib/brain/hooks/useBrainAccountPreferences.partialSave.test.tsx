// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { changedPreferences } from '@seanhogg/builderforce-brain-embedded';

const get = vi.fn();
const update = vi.fn();
vi.mock('@/lib/accountBrainPreferencesApi', () => ({ accountBrainPreferencesApi: { get: (...a: unknown[]) => get(...a), update: (...a: unknown[]) => update(...a) } }));

import { useBrainAccountPreferences } from './useBrainAccountPreferences';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const stored = { effort: 'balanced', thinking: false, webBrowsing: false, modelSelection: { mode: 'auto' }, responseInstructions: '', cloudOrder: 'inferred' };

// The hook's latest value, kept in a holder: a render may not reassign a module binding (react-hooks/globals).
const seen: { api: ReturnType<typeof useBrainAccountPreferences> | null } = { api: null };
function Probe() { seen.api = useBrainAccountPreferences(); return null; }

let root: Root;
beforeEach(() => {
  vi.useFakeTimers();
  get.mockReset().mockResolvedValue({ preferences: stored });
  update.mockReset().mockResolvedValue({ preferences: stored });
  const el = document.createElement('div');
  document.body.appendChild(el);
  root = createRoot(el);
});
afterEach(() => { act(() => root.unmount()); vi.useRealTimers(); });

describe('changedPreferences', () => {
  it('returns only the keys that differ', () => {
    expect(changedPreferences({ a: 1, b: [1], c: { x: 1 } }, { a: 1, b: [1, 2], c: { x: 1 } })).toEqual({ b: [1, 2] });
  });
});

describe('regression: the account preference writer sends only the keys it changed', () => {
  it('sends just the failover key after a failover change, and nothing on load', async () => {
    await act(async () => { root.render(<Probe />); await vi.advanceTimersByTimeAsync(400); });
    expect(update).not.toHaveBeenCalled();
    await act(async () => { seen.api!.setFailover({ autoSelectOnFailover: true, failoverModels: [] }); });
    await act(async () => { await vi.advanceTimersByTimeAsync(400); });
    expect(update).toHaveBeenCalledTimes(1);
    expect(update).toHaveBeenCalledWith({ autoSelectOnFailover: true });
  });

  it('sends just effort after an effort change, leaving the failover keys to other surfaces', async () => {
    await act(async () => { root.render(<Probe />); await vi.advanceTimersByTimeAsync(400); });
    await act(async () => { seen.api!.setEffort('thorough'); });
    await act(async () => { await vi.advanceTimersByTimeAsync(400); });
    expect(update).toHaveBeenCalledWith({ effort: 'thorough' });
  });
});
