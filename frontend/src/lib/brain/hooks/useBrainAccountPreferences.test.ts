// @vitest-environment jsdom
import { describe, expect, it, vi } from 'vitest';
import { act, renderHook, waitFor } from '@testing-library/react';

const api = vi.hoisted(() => ({ get: vi.fn(), update: vi.fn() }));
vi.mock('@/lib/accountBrainPreferencesApi', () => ({ accountBrainPreferencesApi: api }));

import { useBrainAccountPreferences } from './useBrainAccountPreferences';

describe('useBrainAccountPreferences runShaping', () => {
  it('regression: the Canvas composer shares Balanced + thinking OFF as the default run shaping', () => {
    api.get.mockReturnValue(new Promise(() => { /* never settles: defaults only */ }));
    const { result } = renderHook(() => useBrainAccountPreferences());
    expect(result.current.runShaping).toEqual({ effort: 'balanced', thinking: false, webBrowsing: false });
  });

  it('regression: runShaping follows the persisted account preference and changes with the controls', async () => {
    api.get.mockResolvedValue({
      preferences: { effort: 'thorough', thinking: true, webBrowsing: false, modelSelection: { mode: 'auto' }, responseInstructions: '' },
    });
    api.update.mockResolvedValue({});
    const { result } = renderHook(() => useBrainAccountPreferences());
    await waitFor(() => expect(result.current.runShaping).toEqual({ effort: 'thorough', thinking: true, webBrowsing: false }));
    act(() => result.current.setWebBrowsing(true));
    expect(result.current.runShaping.webBrowsing).toBe(true);
    act(() => result.current.setWebBrowsing(false));
    act(() => result.current.setThinking(false));
    expect(result.current.runShaping).toEqual({ effort: 'thorough', thinking: false, webBrowsing: false });
  });
});
