import { describe, expect, it, vi } from 'vitest';
import { renderHook, act } from '@testing-library/react';
import {
  DEFAULT_SHOW_EXECUTION_STEPS,
  EXECUTION_STEPS_STORAGE_KEY,
  readStoredExecutionSteps,
  resolveShowExecutionSteps,
  useExecutionStepsPreference,
  writeStoredExecutionSteps,
} from './useExecutionStepsPreference';

describe('resolveShowExecutionSteps', () => {
  it('is ON unless the person turned it off', () => {
    expect(DEFAULT_SHOW_EXECUTION_STEPS).toBe(true);
    expect(resolveShowExecutionSteps(undefined)).toBe(true);
    expect(resolveShowExecutionSteps(null)).toBe(true);
    expect(resolveShowExecutionSteps('false')).toBe(true);
    expect(resolveShowExecutionSteps(false)).toBe(false);
    expect(resolveShowExecutionSteps(true)).toBe(true);
  });
});

describe('useExecutionStepsPreference', () => {
  it('regression: defaults ON when the store holds no choice', () => {
    const { result } = renderHook(() => useExecutionStepsPreference({ value: undefined, save: vi.fn() }));
    expect(result.current.showExecutionSteps).toBe(true);
  });

  it('reads a stored OFF and writes the new choice through the store', () => {
    const save = vi.fn();
    const { result } = renderHook(() => useExecutionStepsPreference({ value: false, save }));
    expect(result.current.showExecutionSteps).toBe(false);
    act(() => result.current.setShowExecutionSteps(true));
    expect(save).toHaveBeenCalledWith(true);
  });
});

describe('stored execution-steps choice (Web Storage port)', () => {
  const memory = () => {
    const data = new Map<string, string>();
    return { getItem: (k: string) => data.get(k) ?? null, setItem: (k: string, v: string) => void data.set(k, v) };
  };

  it('round-trips both values and treats anything else as never chosen', () => {
    const storage = memory();
    expect(readStoredExecutionSteps(storage)).toBeUndefined();
    writeStoredExecutionSteps(storage, false);
    expect(readStoredExecutionSteps(storage)).toBe(false);
    writeStoredExecutionSteps(storage, true);
    expect(readStoredExecutionSteps(storage)).toBe(true);
    storage.setItem(EXECUTION_STEPS_STORAGE_KEY, 'maybe');
    expect(readStoredExecutionSteps(storage)).toBeUndefined();
  });

  it('survives a missing or throwing store', () => {
    expect(readStoredExecutionSteps(null)).toBeUndefined();
    expect(() => writeStoredExecutionSteps(undefined, true)).not.toThrow();
    const blocked = { getItem: () => { throw new Error('blocked'); }, setItem: () => { throw new Error('full'); } };
    expect(readStoredExecutionSteps(blocked)).toBeUndefined();
    expect(() => writeStoredExecutionSteps(blocked, false)).not.toThrow();
  });

  it('regression: a failed write/read is reported through console.warn, not swallowed', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    const blocked = { getItem: () => { throw new Error('blocked'); }, setItem: () => { throw new Error('full'); } };
    writeStoredExecutionSteps(blocked, false);
    expect(warn).toHaveBeenCalledWith(expect.stringContaining('full'));
    readStoredExecutionSteps(blocked);
    expect(warn).toHaveBeenCalledWith(expect.stringContaining('blocked'));
    warn.mockRestore();
  });
});
