// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';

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

describe('regression: "Show execution steps" on the account Brain preferences (PRD 51 D1)', () => {
  it('defaults ON for an account that never chose, and sends nothing on load', async () => {
    await act(async () => { root.render(<Probe />); await vi.advanceTimersByTimeAsync(400); });
    expect(seen.api!.showExecutionSteps).toBe(true);
    expect(update).not.toHaveBeenCalled();
  });

  it('reads a stored OFF', async () => {
    get.mockResolvedValue({ preferences: { ...stored, showExecutionSteps: false } });
    await act(async () => { root.render(<Probe />); await vi.advanceTimersByTimeAsync(400); });
    expect(seen.api!.showExecutionSteps).toBe(false);
    expect(update).not.toHaveBeenCalled();
  });

  it('sends ONLY the steps key when it is changed (a partial save), and again when it is turned back on', async () => {
    await act(async () => { root.render(<Probe />); await vi.advanceTimersByTimeAsync(400); });
    await act(async () => { seen.api!.setShowExecutionSteps(false); });
    await act(async () => { await vi.advanceTimersByTimeAsync(400); });
    expect(update).toHaveBeenCalledTimes(1);
    expect(update).toHaveBeenLastCalledWith({ showExecutionSteps: false });
    await act(async () => { seen.api!.setShowExecutionSteps(true); });
    await act(async () => { await vi.advanceTimersByTimeAsync(400); });
    expect(update).toHaveBeenLastCalledWith({ showExecutionSteps: true });
  });
});
