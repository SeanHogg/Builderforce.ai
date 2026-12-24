import { describe, expect, it } from 'vitest';
import type { ApplicationRuntime, ServiceLogEntry } from '@seanhogg/builderforce-webcontainers/app';
import type { RunStageEvent } from './runProgress';
import { watchSessionStages } from './serviceStages';

type StateChange = Parameters<Parameters<ApplicationRuntime['onStateChange']>[0]>[0];

describe('watchSessionStages', () => {
  it('regression: disposing the session stops the watcher even when logs() never closes', async () => {
    const appListeners = new Set<(change: StateChange) => void>();
    let cancelled = false;
    // A log stream that never closes on its own.
    const logs = new ReadableStream<ServiceLogEntry>({ cancel: () => { cancelled = true; } });
    const app = {
      onStateChange: (listener: (change: StateChange) => void) => { appListeners.add(listener); return () => { appListeners.delete(listener); }; },
      logs: () => logs,
    };
    const sessionListeners = new Set<() => void>();
    let stopped = false;
    const session = {
      onState: (listener: () => void) => { sessionListeners.add(listener); return () => { sessionListeners.delete(listener); }; },
      stopped: () => stopped,
    };
    const stages: RunStageEvent[] = [];
    watchSessionStages(session, app, { stage: (e) => stages.push(e), output: () => undefined }, { commandOf: () => undefined, urlOf: () => undefined });
    expect(appListeners.size).toBe(1);

    // A state change while running keeps the watch.
    sessionListeners.forEach((listener) => listener());
    expect(appListeners.size).toBe(1);

    // The session is disposed (its last notify reads stopped): every subscription ends.
    stopped = true;
    sessionListeners.forEach((listener) => listener());
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(appListeners.size).toBe(0);
    expect(sessionListeners.size).toBe(0);
    expect(cancelled).toBe(true);
    appListeners.forEach((listener) => listener({ serviceId: 'web', from: 'preparing', to: 'starting' }));
    expect(stages).toEqual([]);
  });
});
