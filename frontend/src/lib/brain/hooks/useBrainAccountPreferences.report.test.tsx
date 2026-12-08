// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';

const get = vi.fn();
const update = vi.fn();
const recorded = vi.fn();
const recordedFailure = vi.fn();
vi.mock('@/lib/accountBrainPreferencesApi', () => ({ accountBrainPreferencesApi: { get: (...a: unknown[]) => get(...a), update: (...a: unknown[]) => update(...a) } }));
vi.mock('@/lib/reportError', () => ({ recordedFailure: (what: string, fallback: unknown) => { recordedFailure(what, fallback); return recorded; } }));

import { useBrainAccountPreferences } from './useBrainAccountPreferences';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

// The hook's latest value, kept in a holder: a render may not reassign a module binding (react-hooks/globals).
const seen: { api: ReturnType<typeof useBrainAccountPreferences> | null } = { api: null };
function Probe() { seen.api = useBrainAccountPreferences(); return null; }

let root: Root;
beforeEach(() => {
  vi.useFakeTimers();
  recorded.mockReset();
  recordedFailure.mockReset();
  update.mockReset();
  const el = document.createElement('div');
  document.body.appendChild(el);
  root = createRoot(el);
});
afterEach(() => { act(() => root.unmount()); vi.useRealTimers(); });

describe('regression: the account preference reads and writes report their failures', () => {
  it('a failed read is reported (the defaults stand)', async () => {
    const failure = new Error('401');
    get.mockReset().mockRejectedValue(failure);
    await act(async () => { root.render(<Probe />); await vi.advanceTimersByTimeAsync(400); });
    expect(recorded).toHaveBeenCalledWith(failure);
    expect(seen.api!.effort).toBe('balanced');
  });

  it('a failed save is reported', async () => {
    const failure = new Error('500');
    get.mockReset().mockResolvedValue({ preferences: { effort: 'balanced', thinking: false, webBrowsing: false, modelSelection: { mode: 'auto' }, responseInstructions: '' } });
    update.mockRejectedValue(failure);
    await act(async () => { root.render(<Probe />); await vi.advanceTimersByTimeAsync(400); });
    await act(async () => { seen.api!.setEffort('thorough'); });
    await act(async () => { await vi.advanceTimersByTimeAsync(400); });
    expect(recorded).toHaveBeenCalledWith(failure);
  });
});
