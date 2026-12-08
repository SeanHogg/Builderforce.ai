// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, createElement } from 'react';
import { createRoot } from 'react-dom/client';
import { EXECUTION_STEPS_STORAGE_KEY } from '@seanhogg/builderforce-brain-embedded';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

/** Minimal renderHook (this package does not depend on @testing-library/react). */
function renderHook<T>(hook: () => T): { result: { current: T }; unmount: () => void } {
  const result = { current: undefined as unknown as T };
  const Probe = () => { result.current = hook(); return null; };
  const host = document.createElement('div');
  const root = createRoot(host);
  act(() => root.render(createElement(Probe)));
  return { result, unmount: () => act(() => root.unmount()) };
}

// Changed (forced): the hook now reads/saves the choice through the host bridge, whose module needs the VS Code API at import.
const request = vi.fn();
vi.mock('../bridge/vscodeBridge', () => ({ request: (...a: unknown[]) => request(...a) }));

import { useRunShaping } from './useRunShaping';

const settle = () => act(async () => { await Promise.resolve(); await Promise.resolve(); });

// This package's jsdom has no usable `localStorage` (opaque origin), so the webview's storage is a memory stand-in (as `autoApprove.test.ts` does).
const memory = new Map<string, string>();
const storage = {
  getItem: (k: string) => memory.get(k) ?? null,
  setItem: (k: string, v: string) => { memory.set(k, v); },
  removeItem: (k: string) => { memory.delete(k); },
  clear: () => memory.clear(),
};
Object.defineProperty(window, 'localStorage', { value: storage, configurable: true });
Object.defineProperty(globalThis, 'localStorage', { value: storage, configurable: true });

beforeEach(() => { request.mockReset().mockResolvedValue({}); });
afterEach(() => window.localStorage.clear());

describe('useRunShaping - show execution steps', () => {
  it('regression: execution steps are ON by default (nothing stored)', () => {
    const { result } = renderHook(() => useRunShaping());
    expect(result.current.showExecutionSteps).toBe(true);
  });

  it('turns OFF, persists the choice, and restores it on the next mount', () => {
    const first = renderHook(() => useRunShaping());
    act(() => first.result.current.setShowExecutionSteps(false));
    expect(first.result.current.showExecutionSteps).toBe(false);
    expect(window.localStorage.getItem(EXECUTION_STEPS_STORAGE_KEY)).toBe('false');
    first.unmount();

    const second = renderHook(() => useRunShaping());
    expect(second.result.current.showExecutionSteps).toBe(false);
  });

  it('regression: the account\'s choice (read through the host) wins over this webview\'s storage, so a change made on the web reaches VS Code', async () => {
    window.localStorage.setItem(EXECUTION_STEPS_STORAGE_KEY, 'true');
    request.mockResolvedValueOnce({ showExecutionSteps: false });
    const { result } = renderHook(() => useRunShaping());
    await settle();
    expect(request).toHaveBeenCalledWith('executionSteps.get');
    expect(result.current.showExecutionSteps).toBe(false);
    expect(window.localStorage.getItem(EXECUTION_STEPS_STORAGE_KEY)).toBe('false');
  });

  it('regression: a change in VS Code is saved to the account through the host, and only the changed key is sent', async () => {
    const { result } = renderHook(() => useRunShaping());
    await settle();
    act(() => result.current.setShowExecutionSteps(false));
    await settle();
    expect(request).toHaveBeenCalledWith('executionSteps.set', { showExecutionSteps: false });
  });

  // Changed (forced): the account stores only an explicit OFF, so a SUCCESSFUL read with no value now means ON and overwrites a stale local OFF.
  it('regression: a successful account read with no stored value means ON and overwrites a stale local OFF (web turned steps back on)', async () => {
    window.localStorage.setItem(EXECUTION_STEPS_STORAGE_KEY, 'false');
    request.mockResolvedValueOnce({ showExecutionSteps: undefined });
    const { result } = renderHook(() => useRunShaping());
    await settle();
    expect(result.current.showExecutionSteps).toBe(true);
    expect(window.localStorage.getItem(EXECUTION_STEPS_STORAGE_KEY)).toBe('true');
  });

  it('regression: a FAILED account read keeps the local OFF', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    window.localStorage.setItem(EXECUTION_STEPS_STORAGE_KEY, 'false');
    request.mockRejectedValueOnce(new Error('offline'));
    const { result } = renderHook(() => useRunShaping());
    await settle();
    expect(result.current.showExecutionSteps).toBe(false);
    warn.mockRestore();
  });

  it('regression: two quick toggles are saved in order - the second PUT starts only after the first settled', async () => {
    const puts: Array<{ show: boolean; done: () => void }> = [];
    request.mockImplementation((type: string, body?: { showExecutionSteps: boolean }) => (
      type === 'executionSteps.set'
        ? new Promise((resolve) => { puts.push({ show: body!.showExecutionSteps, done: () => resolve({}) }); })
        : Promise.resolve({ showExecutionSteps: false })
    ));
    const { result } = renderHook(() => useRunShaping());
    await settle();
    act(() => result.current.setShowExecutionSteps(true));
    act(() => result.current.setShowExecutionSteps(false));
    await settle();
    expect(puts.map((p) => p.show)).toEqual([true]);
    await act(async () => { puts[0]!.done(); });
    await settle();
    expect(puts.map((p) => p.show)).toEqual([true, false]);
  });

  it('regression: a failed account read or save keeps the local choice and is reported, never swallowed', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    request.mockRejectedValueOnce(new Error('401 signed out'));
    const { result } = renderHook(() => useRunShaping());
    await settle();
    expect(warn).toHaveBeenCalledWith(expect.stringContaining('401 signed out'));
    request.mockRejectedValueOnce(new Error('HTTP 500'));
    act(() => result.current.setShowExecutionSteps(false));
    await settle();
    expect(result.current.showExecutionSteps).toBe(false);
    expect(warn).toHaveBeenCalledWith(expect.stringContaining('HTTP 500'));
    warn.mockRestore();
  });

  it('regression: an account read that lands AFTER the person chose here does not overwrite their choice', async () => {
    let answer: (value: unknown) => void = () => {};
    request.mockImplementationOnce(() => new Promise((resolve) => { answer = resolve; }));
    const { result } = renderHook(() => useRunShaping());
    act(() => result.current.setShowExecutionSteps(false));
    await act(async () => { answer({ showExecutionSteps: true }); });
    await settle();
    expect(result.current.showExecutionSteps).toBe(false);
  });
});
