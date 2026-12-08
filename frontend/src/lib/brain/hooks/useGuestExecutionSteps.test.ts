// @vitest-environment jsdom
import { beforeEach, describe, expect, it } from 'vitest';
import { act, renderHook } from '@testing-library/react';
import { EXECUTION_STEPS_STORAGE_KEY } from '@seanhogg/builderforce-brain-embedded';
import { useGuestExecutionSteps } from './useGuestExecutionSteps';

describe('useGuestExecutionSteps', () => {
  beforeEach(() => { window.localStorage.clear(); });

  it('is ON until the visitor turns it off', () => {
    const { result } = renderHook(() => useGuestExecutionSteps());
    expect(result.current.showExecutionSteps).toBe(true);
  });

  it('regression: a visitor\'s choice is kept in this browser and read back on the next visit', () => {
    const first = renderHook(() => useGuestExecutionSteps());
    act(() => first.result.current.setShowExecutionSteps(false));
    expect(first.result.current.showExecutionSteps).toBe(false);
    expect(window.localStorage.getItem(EXECUTION_STEPS_STORAGE_KEY)).toBe('false');
    first.unmount();

    const next = renderHook(() => useGuestExecutionSteps());
    expect(next.result.current.showExecutionSteps).toBe(false);
  });
});
