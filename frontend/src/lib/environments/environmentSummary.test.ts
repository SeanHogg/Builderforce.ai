import { describe, expect, it } from 'vitest';
import type { RunService, RunSession } from '@/lib/runTarget/runTarget';
import { fixtureView, RUNNING_STATES } from '@/test/environmentFixtures';
import { summarizeEnvironment } from './environmentSummary';

function session(overrides: Partial<RunSession>): RunSession {
  return {
    targetId: 'browser',
    services: () => [],
    url: () => undefined,
    logs: () => new ReadableStream({ start: (controller) => controller.close() }),
    restart: async () => undefined,
    stop: async () => undefined,
    onState: () => () => undefined,
    ...overrides,
  };
}

describe('summarizeEnvironment', () => {
  it('summarises a browser run from its projection: name, environment, tier and a state per service', () => {
    const view = fixtureView(RUNNING_STATES, { name: 'Shop' });
    const summary = summarizeEnvironment({
      key: '7', projectId: '7',
      session: session({ environment: () => view, stopService: async () => undefined, startService: async () => undefined }),
    });
    expect(summary).toMatchObject({ key: '7', target: 'browser', name: 'Shop', environment: 'development', tier: 'non-production', managed: true });
    expect(summary.services).toEqual([
      { id: 'db', state: 'running' }, { id: 'migrate', state: 'finished' }, { id: 'api', state: 'running' }, { id: 'web', state: 'running' },
    ]);
  });

  it('summarises a run with no projection (a container preview) from its services and marks it unmanaged', () => {
    const services: RunService[] = [
      { id: 'app', state: 'live', previewable: true }, { id: 'worker', state: 'starting', previewable: false },
      { id: 'x', state: 'failed', previewable: false }, { id: 'y', state: 'stopped', previewable: false },
    ];
    const summary = summarizeEnvironment({ key: '9', projectId: '9', session: session({ targetId: 'container', services: () => services }) });
    expect(summary).toMatchObject({ target: 'container', name: null, environment: null, tier: null, managed: false });
    expect(summary.services.map((service) => service.state)).toEqual(['running', 'starting', 'failed', 'stopped']);
  });

  it('is not managed when the session cannot start or stop a service', () => {
    const summary = summarizeEnvironment({ key: '7', projectId: '7', session: session({ environment: () => fixtureView(RUNNING_STATES) }) });
    expect(summary.managed).toBe(false);
  });
});
