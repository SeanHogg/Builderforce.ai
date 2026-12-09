import { afterEach, describe, expect, it, vi } from 'vitest';
import { publishActiveRun, withdrawActiveRun } from './activeRun';
import { environmentRegistry } from './environmentRegistry';
import type { RunSession } from './runTarget';

function fakeSession(): RunSession & { emit(): void; listeners: Set<() => void>; halt(): void } {
  const listeners = new Set<() => void>();
  let halted = false;
  return {
    targetId: 'browser',
    services: () => [],
    url: () => undefined,
    logs: () => new ReadableStream({ start: (controller) => controller.close() }),
    restart: async () => undefined,
    stop: async () => undefined,
    stopped: () => halted,
    onState(listener) { listeners.add(listener); return () => { listeners.delete(listener); }; },
    emit: () => listeners.forEach((listener) => listener()),
    halt: () => { halted = true; },
    listeners,
  };
}

const published: Array<[string, RunSession]> = [];
function publish(projectId: string, session: RunSession) {
  published.push([projectId, session]);
  publishActiveRun({ projectId, session, declined: [], blueprint: null });
}

afterEach(() => {
  for (const [projectId, session] of published.splice(0)) withdrawActiveRun(projectId, session);
});

describe('environmentRegistry', () => {
  it('lists every run this tab holds that has not stopped', () => {
    const live = fakeSession();
    const ended = fakeSession();
    publish('1', live);
    publish('2', ended);
    ended.halt();
    expect(environmentRegistry.list().map((env) => env.projectId)).toEqual(['1']);
    expect(environmentRegistry.list()[0]!.session).toBe(live);
  });

  it('tells a subscriber when a run appears and when it is withdrawn', () => {
    const listener = vi.fn();
    const off = environmentRegistry.subscribe(listener);
    const session = fakeSession();
    publish('1', session);
    expect(listener).toHaveBeenCalledTimes(1);
    withdrawActiveRun('1', session);
    expect(listener).toHaveBeenCalledTimes(2);
    off();
  });

  it('tells a subscriber about a state change inside a listed run — the runtime event path', () => {
    const session = fakeSession();
    publish('1', session);
    const listener = vi.fn();
    const off = environmentRegistry.subscribe(listener);
    session.emit();
    expect(listener).toHaveBeenCalledTimes(1);
    off();
  });

  it('regression: a run that appears after subscribing is wired for state changes too', () => {
    const listener = vi.fn();
    const off = environmentRegistry.subscribe(listener);
    const session = fakeSession();
    publish('1', session);
    listener.mockClear();
    session.emit();
    expect(listener).toHaveBeenCalledTimes(1);
    off();
  });

  it('unsubscribing releases the registry listener and every session listener', () => {
    const session = fakeSession();
    publish('1', session);
    const listener = vi.fn();
    const off = environmentRegistry.subscribe(listener);
    expect(session.listeners.size).toBe(1);
    off();
    expect(session.listeners.size).toBe(0);
    publish('2', fakeSession());
    session.emit();
    expect(listener).not.toHaveBeenCalled();
  });
});
