import { describe, expect, it, vi } from 'vitest';
import { environmentRegistry, registerEnvironmentSource, type EnvironmentSource, type LiveEnvironment } from './environmentRegistry';
import type { RunSession } from './runTarget';

function fakeSource(keys: string[]): EnvironmentSource & { emit(): void; listeners: Set<() => void> } {
  const listeners = new Set<() => void>();
  return {
    list: () => keys.map((key): LiveEnvironment => ({ key, projectId: key, session: { targetId: 'browser' } as RunSession })),
    subscribe(listener) { listeners.add(listener); return () => { listeners.delete(listener); }; },
    emit: () => listeners.forEach((listener) => listener()),
    listeners,
  };
}

describe('registerEnvironmentSource', () => {
  it('lists the environments of every registered source and drops them on unregister', () => {
    const source = fakeSource(['launcher:a']);
    const off = registerEnvironmentSource(source);
    expect(environmentRegistry.list().map((env) => env.key)).toContain('launcher:a');
    off();
    expect(environmentRegistry.list().map((env) => env.key)).not.toContain('launcher:a');
  });

  it('regression: a source registered after subscribing is heard (the registry rewires on a source-set change)', () => {
    const listener = vi.fn();
    const offListen = environmentRegistry.subscribe(listener);
    const source = fakeSource(['launcher:b']);
    const off = registerEnvironmentSource(source);
    expect(listener).toHaveBeenCalledTimes(1);
    listener.mockClear();
    source.emit();
    expect(listener).toHaveBeenCalledTimes(1);
    off();
    offListen();
  });

  it('unsubscribing releases the listener from every source', () => {
    const source = fakeSource([]);
    const off = registerEnvironmentSource(source);
    const offListen = environmentRegistry.subscribe(() => undefined);
    expect(source.listeners.size).toBe(1);
    offListen();
    expect(source.listeners.size).toBe(0);
    off();
  });

  it('registering the same source twice lists it once', () => {
    const source = fakeSource(['launcher:c']);
    const off = registerEnvironmentSource(source);
    registerEnvironmentSource(source);
    expect(environmentRegistry.list().filter((env) => env.key === 'launcher:c')).toHaveLength(1);
    off();
  });
});
