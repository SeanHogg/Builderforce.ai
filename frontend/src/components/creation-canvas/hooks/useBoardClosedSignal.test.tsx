import { StrictMode } from 'react';
import { cleanup, renderHook } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { useBoardClosedSignal } from './useBoardClosedSignal';

const nextTask = () => new Promise((resolve) => { setTimeout(resolve, 5); });

afterEach(cleanup);

describe('useBoardClosedSignal', () => {
  it('aborts once the board has unmounted', async () => {
    const { result, unmount } = renderHook(() => useBoardClosedSignal('a'));
    const signal = result.current();
    await nextTask();
    expect(signal.aborted).toBe(false);
    unmount();
    await nextTask();
    expect(signal.aborted).toBe(true);
  });

  it('regression: the unmount strict mode simulates ends nothing', async () => {
    const { result, unmount } = renderHook(() => useBoardClosedSignal('a'), { wrapper: StrictMode });
    const signal = result.current();
    await nextTask();
    expect(signal.aborted).toBe(false);
    expect(result.current()).toBe(signal);
    unmount();
    await nextTask();
    expect(signal.aborted).toBe(true);
  });

  it('ends one board and starts the next when the board shown changes', async () => {
    const { result, rerender } = renderHook(({ id }) => useBoardClosedSignal(id), { initialProps: { id: 'a' } });
    const first = result.current();
    rerender({ id: 'b' });
    await nextTask();
    expect(first.aborted).toBe(true);
    expect(result.current().aborted).toBe(false);
  });
});
