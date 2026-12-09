import { describe, expect, it, vi } from 'vitest';
import type { RunLogLine } from '@/lib/runTarget/runTarget';
import type { LauncherEnvironmentEntry } from '../../../src/panels/bridgeProtocol';
import { createLauncherEnvironmentSource, takeNewLines } from './launcherEnvironmentSource';

function entry(id: string, state: 'running' | 'stopped' | 'failed' = 'running', logs?: RunLogLine[]): LauncherEnvironmentEntry {
  return {
    id,
    view: {
      id, name: id, environment: 'dev', tier: null, edges: [], issues: [], freshness: { updatedAt: 1 },
      services: [{
        id: 'web', type: 'frontend', role: 'frontend', runtime: 'node', state, oneShot: false, finished: false,
        url: 'https://web.localhost', restarts: 0, dependsOn: [], waitingOn: [],
        ...(state === 'failed' ? { lastError: { phase: 'start', message: 'boom' } } : {}),
      } as never],
    },
    ...(logs ? { logs } : {}),
  };
}
const transport = () => ({ sync: vi.fn(), command: vi.fn(async () => undefined) });

describe('createLauncherEnvironmentSource', () => {
  it('lists each launcher as an environment whose session projects the host view', () => {
    const source = createLauncherEnvironmentSource(transport());
    source.receive([entry('a')]);
    const [live] = source.list();
    expect(live!.key).toBe('launcher:a');
    expect(live!.session.environment!()!.name).toBe('a');
    expect(live!.session.services()).toEqual([{ id: 'web', state: 'live', previewable: true, url: 'https://web.localhost' }]);
    expect(live!.session.url('web')).toBe('https://web.localhost');
  });

  it('maps a failed service with its error', () => {
    const source = createLauncherEnvironmentSource(transport());
    source.receive([entry('a', 'failed')]);
    expect(source.list()[0]!.session.services()[0]).toMatchObject({ state: 'failed', error: 'boom' });
  });

  it('sends restart / stopService / startService / stop to the host as commands', async () => {
    const t = transport();
    const source = createLauncherEnvironmentSource(t);
    source.receive([entry('a')]);
    const { session } = source.list()[0]!;
    await session.restart('web');
    await session.stopService!('web');
    await session.startService!('web');
    await session.stop();
    expect(t.command.mock.calls).toEqual([
      ['a', 'restart', 'web'], ['a', 'stopService', 'web'], ['a', 'startService', 'web'], ['a', 'stopEnvironment', undefined],
    ]);
  });

  it('keeps one session per id across frames and tells its listeners and the source listeners', () => {
    const source = createLauncherEnvironmentSource(transport());
    source.receive([entry('a')]);
    const first = source.list()[0]!.session;
    const onState = vi.fn();
    const onSource = vi.fn();
    first.onState(onState);
    source.subscribe(onSource);
    source.receive([entry('a', 'stopped')]);
    expect(source.list()[0]!.session).toBe(first);
    expect(first.services()[0]!.state).toBe('stopped');
    expect(onState).toHaveBeenCalledTimes(1);
    expect(onSource).toHaveBeenCalledTimes(1);
  });

  it('regression: a launcher missing from a frame leaves the list and its session reads as stopped', () => {
    const source = createLauncherEnvironmentSource(transport());
    source.receive([entry('a'), entry('b')]);
    const gone = source.list().find((env) => env.key === 'launcher:b')!.session;
    source.receive([entry('a')]);
    expect(source.list().map((env) => env.key)).toEqual(['launcher:a']);
    expect(gone.stopped!()).toBe(true);
    expect(gone.environment!()).toBeUndefined();
  });

  it('a command on an ended session is a no-op, not a host round trip', async () => {
    const t = transport();
    const source = createLauncherEnvironmentSource(t);
    source.receive([entry('a')]);
    const { session } = source.list()[0]!;
    source.receive([]);
    await session.stop();
    expect(t.command).not.toHaveBeenCalled();
  });

  it('streams logs: history first, then only the new lines of each frame, filtered by service', async () => {
    const source = createLauncherEnvironmentSource(transport());
    source.receive([entry('a', 'running', [{ serviceId: 'web', text: 'one', at: 1 }, { serviceId: 'db', text: 'x', at: 1 }])]);
    const reader = source.list()[0]!.session.logs('web').getReader();
    expect((await reader.read()).value).toMatchObject({ text: 'one' });
    source.receive([entry('a', 'running', [{ serviceId: 'web', text: 'one', at: 1 }, { serviceId: 'db', text: 'x', at: 1 }, { serviceId: 'web', text: 'two', at: 2 }])]);
    expect((await reader.read()).value).toMatchObject({ text: 'two' });
    source.receive([]);
    expect((await reader.read()).done).toBe(true);
  });
});

describe('takeNewLines', () => {
  it('returns each line once across overlapping tail windows, including several at the same time', () => {
    const cursor = { tail: [] as RunLogLine[] };
    const a = { serviceId: 'w', text: 'a', at: 5 };
    const b = { serviceId: 'w', text: 'b', at: 5 };
    expect(takeNewLines([a], cursor)).toEqual([a]);
    expect(takeNewLines([a, b], cursor)).toEqual([b]);
    expect(takeNewLines([a, b], cursor)).toEqual([]);
  });
});
