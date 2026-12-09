import { describe, expect, it, vi } from 'vitest';
import type { ApplicationRuntime } from '@seanhogg/builderforce-webcontainers/app';
import { FIXTURE_SPEC } from '@/test/environmentFixtures';

const recorded = vi.fn();
vi.mock('@/lib/reportError', () => ({ recordedFailure: () => recorded }));

const { browserRunSession } = await import('./browserRunSession');

const fakeApp = () => ({
  applicationId: 'app:7',
  listServices: () => [],
  getUrl: () => undefined,
  dispose: async () => undefined,
  onStateChange: () => () => undefined,
  onError: () => () => undefined,
}) as unknown as ApplicationRuntime;

describe('browser session identity', () => {
  it('regression: the application\'s name reaches the projection, so titles can show it', () => {
    const { session } = browserRunSession(fakeApp(), undefined, undefined, undefined, { spec: FIXTURE_SPEC as never, name: 'Shop', environment: 'development', tier: 'non-production' });
    expect(session.environment?.()?.name).toBe('Shop');
  });

  it('has no name when the manifest declares none', () => {
    const { session } = browserRunSession(fakeApp(), undefined, undefined, undefined, { spec: FIXTURE_SPEC as never });
    expect(session.environment?.()?.name).toBeNull();
  });

  it('regression: an invalid graph has no topology, and the failure is recorded once, not on every read', () => {
    const cycle = {
      projectId: '7',
      services: [
        { id: 'a', type: 'application', runtime: 'node', command: 'node', dependsOn: ['b'] },
        { id: 'b', type: 'application', runtime: 'node', command: 'node', dependsOn: ['a'] },
      ],
    };
    const { session } = browserRunSession(fakeApp(), undefined, undefined, undefined, { spec: cycle as never });
    expect(session.topology?.()).toBeUndefined();
    expect(session.topology?.()).toBeUndefined();
    expect(session.topology?.()).toBeUndefined();
    expect(recorded).toHaveBeenCalledTimes(1);
  });
});
