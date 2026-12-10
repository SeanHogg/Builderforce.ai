import { describe, expect, it, vi } from 'vitest';
import { environmentRegistry, registerEnvironmentSource, type EnvironmentSource } from './environmentRegistry';

const source = (): EnvironmentSource => ({ list: () => [], subscribe: () => () => undefined });

describe('registerEnvironmentSource', () => {
  it('regression: the same source object is one registration and only its first remover removes it', () => {
    const only = source();
    const listener = vi.fn();
    const off = environmentRegistry.subscribe(listener);
    const removeFirst = registerEnvironmentSource(only);
    const removeSecond = registerEnvironmentSource(only);
    expect(listener).toHaveBeenCalledTimes(1);

    removeSecond(); // a repeat is not a registration: it removes nothing
    expect(listener).toHaveBeenCalledTimes(1);

    removeFirst();
    expect(listener).toHaveBeenCalledTimes(2);
    removeFirst(); // once only
    expect(listener).toHaveBeenCalledTimes(2);
    off();
  });

  it('regression: a stale remover cannot remove a later registration of the same source', () => {
    const only = source();
    const listener = vi.fn();
    const off = environmentRegistry.subscribe(listener);
    const removeOld = registerEnvironmentSource(only);
    removeOld();
    const removeNew = registerEnvironmentSource(only);
    const calls = listener.mock.calls.length;
    removeOld();
    expect(listener).toHaveBeenCalledTimes(calls);
    removeNew();
    expect(listener).toHaveBeenCalledTimes(calls + 1);
    off();
  });
});
