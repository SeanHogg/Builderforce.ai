import { describe, expect, it, vi } from 'vitest';
import type { ApplicationRuntime, ServiceSnapshot } from '@seanhogg/builderforce-webcontainers/app';
import { FIXTURE_SPEC } from '@/test/environmentFixtures';
import { browserRunSession } from './browserRunSession';

const snapshot = (overrides: Partial<ServiceSnapshot>): ServiceSnapshot => ({
  id: 'api', type: 'application', runtime: 'node', role: 'backend', state: 'running', restarts: 0, ...overrides,
});

function fakeApp(services: ServiceSnapshot[], entries: unknown[] = []) {
  const stateListeners = new Set<(change: unknown) => void>();
  const app = {
    applicationId: 'app:7',
    listServices: vi.fn(() => services),
    getUrl: () => undefined,
    logs: vi.fn(() => new ReadableStream({ start(controller) { entries.forEach((entry) => controller.enqueue(entry)); controller.close(); } })),
    restart: vi.fn(async () => undefined),
    stopService: vi.fn(async () => undefined),
    startService: vi.fn(async () => undefined),
    dispose: vi.fn(async () => undefined),
    onStateChange: vi.fn((listener: (change: unknown) => void) => { stateListeners.add(listener); return () => { stateListeners.delete(listener); }; }),
    onError: vi.fn(() => () => undefined),
  };
  return { app: app as unknown as ApplicationRuntime, mocks: app, emitState: () => stateListeners.forEach((listener) => listener({})) };
}

const identity = { spec: FIXTURE_SPEC as never, environment: 'development', tier: 'non-production' as const };

describe('browser session environment', () => {
  it('projects the runtime’s services as an environment view in the runtime’s own order', () => {
    const { app } = fakeApp([
      snapshot({ id: 'db', type: 'database', runtime: 'pglite', state: 'running', port: 5432 }),
      snapshot({ id: 'migrate', state: 'stopped', exitCode: 0 }),
      snapshot({ id: 'api', state: 'failed', restarts: 2, error: { serviceId: 'api', phase: 'exit', message: 'exit 1', willRestart: false, exitCode: 1 } }),
    ]);
    const view = browserRunSession(app, undefined, undefined, undefined, identity).session.environment?.();
    expect(view).toMatchObject({ id: 'app:7', environment: 'development', tier: 'non-production' });
    expect(view?.services.map((service) => [service.id, service.state])).toEqual([
      ['db', 'running'], ['migrate', 'stopped'], ['api', 'failed'], ['web', 'discovered'],
    ]);
    expect(view?.services.find((service) => service.id === 'api')).toMatchObject({ restarts: 2, lastError: { phase: 'exit', message: 'exit 1' } });
    expect(view?.services.find((service) => service.id === 'migrate')?.finished).toBe(true);
    expect(view?.services.find((service) => service.id === 'web')?.waitingOn).toEqual(['api']);
  });

  it('has no environment without an identity (the existing four-argument callers) and none after disposal', async () => {
    const { app } = fakeApp([snapshot({})]);
    expect(browserRunSession(app).session.environment?.()).toBeUndefined();
    const handle = browserRunSession(app, undefined, undefined, undefined, identity);
    expect(handle.session.environment?.()).toBeDefined();
    await handle.session.stop();
    expect(handle.session.environment?.()).toBeUndefined();
    expect(handle.session.topology?.()).toBeUndefined();
  });

  it('lays out the spec as start layers', () => {
    const { app } = fakeApp([]);
    const layout = browserRunSession(app, undefined, undefined, undefined, identity).session.topology?.();
    expect(layout?.layers).toEqual([['db'], ['migrate'], ['api'], ['web']]);
    expect(layout?.nodes.find((node) => node.id === 'api')?.port).toBe(8787);
  });

  it('freshness moves when the runtime reports a change', async () => {
    vi.useFakeTimers();
    try {
      vi.setSystemTime(1000);
      const { app, emitState } = fakeApp([snapshot({})]);
      const { session } = browserRunSession(app, undefined, undefined, undefined, identity);
      const before = session.environment?.()?.freshness.updatedAt;
      vi.setSystemTime(5000);
      emitState();
      expect(session.environment?.()?.freshness.updatedAt).toBeGreaterThan(before!);
    } finally {
      vi.useRealTimers();
    }
  });
});

describe('browser session stopService / startService', () => {
  it('delegates to the runtime', async () => {
    const { app, mocks } = fakeApp([snapshot({})]);
    const { session } = browserRunSession(app);
    await session.stopService?.('api');
    await session.startService?.('api');
    expect(mocks.stopService).toHaveBeenCalledWith('api');
    expect(mocks.startService).toHaveBeenCalledWith('api');
  });

  it('lets a rejected start through, so the caller can tell the user’s own stop from a fault', async () => {
    const { app, mocks } = fakeApp([snapshot({})]);
    mocks.startService.mockRejectedValueOnce(new Error('stopped'));
    await expect(browserRunSession(app).session.startService?.('api')).rejects.toThrow('stopped');
  });

  it('are no-ops once the session was stopped', async () => {
    const { app, mocks } = fakeApp([snapshot({})]);
    const { session } = browserRunSession(app);
    await session.stop();
    await session.stopService?.('api');
    await session.startService?.('api');
    expect(mocks.stopService).not.toHaveBeenCalled();
    expect(mocks.startService).not.toHaveBeenCalled();
  });
});

describe('browser session logs', () => {
  it('regression: carries a runtime note’s source and leaves a service’s own output unmarked', async () => {
    const { app } = fakeApp([snapshot({})], [
      { serviceId: 'api', source: 'output', text: 'listening', at: 1 },
      { serviceId: 'api', source: 'runtime', text: 'exited 1', at: 2 },
    ]);
    const reader = browserRunSession(app).session.logs().getReader();
    expect((await reader.read()).value).toEqual({ serviceId: 'api', text: 'listening', at: 1 });
    expect((await reader.read()).value).toEqual({ serviceId: 'api', text: 'exited 1', at: 2, source: 'runtime' });
  });
});
