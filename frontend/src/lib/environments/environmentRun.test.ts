import { describe, expect, it, vi } from 'vitest';
import type { RunSession } from '@/lib/runTarget/runTarget';
import { fixtureView, RUNNING_STATES } from '@/test/environmentFixtures';
import { failureMessage, runEnvironmentCommand } from './environmentCommands';

vi.mock('@seanhogg/builderforce-webcontainers/app', () => ({
  isStoppedByUser: (error: unknown) => (error as { name?: string } | null)?.name === 'StoppedByUser',
}));

const stoppedByUser = () => Object.assign(new Error('stopped by user'), { name: 'StoppedByUser' });

function session(stop: (id: string) => Promise<void>, start: (id: string) => Promise<void>): RunSession {
  return { targetId: 'browser', stopService: vi.fn(stop), startService: vi.fn(start) } as unknown as RunSession;
}

describe('runEnvironmentCommand', () => {
  // The fixture: db -> migrate -> api -> web. One root (db), one leaf (web).
  const view = fixtureView(RUNNING_STATES);
  const multi = fixtureView(RUNNING_STATES.map((state) => ({ ...state })), {
    spec: {
      projectId: '7',
      services: [
        { id: 'a', type: 'application', runtime: 'node', command: 'node' },
        { id: 'b', type: 'application', runtime: 'node', command: 'node' },
        { id: 'c', type: 'application', runtime: 'node', command: 'node', dependsOn: ['a'] },
        { id: 'd', type: 'application', runtime: 'node', command: 'node', dependsOn: ['b'] },
      ],
    } as never,
  });

  it('regression: stop all stops every root even when one throws, then reports every failure at once', async () => {
    const live = session(async (id) => { if (id === 'a') throw new Error('a would not stop'); }, async () => undefined);
    const outcome = await runEnvironmentCommand(live, multi, 'stopAll').catch((error: unknown) => error);
    expect(live.stopService).toHaveBeenCalledWith('a');
    expect(live.stopService).toHaveBeenCalledWith('b');
    expect(outcome).toBeInstanceOf(AggregateError);
    expect((outcome as AggregateError).errors).toHaveLength(1);
  });

  it('stops quietly when every root stops', async () => {
    const live = session(async () => undefined, async () => undefined);
    await expect(runEnvironmentCommand(live, view, 'stopAll')).resolves.toBeUndefined();
    expect(live.startService).not.toHaveBeenCalled();
  });

  it('regression: start all starts every leaf even when one rejects, and rethrows the failures that are not the user stopping it', async () => {
    const live = session(async () => undefined, async (id) => {
      if (id === 'c') throw new Error('c failed to start');
      if (id === 'd') throw stoppedByUser();
    });
    const outcome = await runEnvironmentCommand(live, multi, 'startAll').catch((error: unknown) => error);
    expect(live.startService).toHaveBeenCalledWith('c');
    expect(live.startService).toHaveBeenCalledWith('d');
    expect((outcome as AggregateError).errors.map((error: Error) => error.message)).toEqual(['c failed to start']);
  });

  it('regression: a start the user cut short is not a failure', async () => {
    const live = session(async () => undefined, async () => { throw stoppedByUser(); });
    await expect(runEnvironmentCommand(live, view, 'startAll')).resolves.toBeUndefined();
  });

  it('restarts as stop then start, and does not start what failed to stop', async () => {
    const order: string[] = [];
    const ok = session(async (id) => { order.push(`stop ${id}`); }, async (id) => { order.push(`start ${id}`); });
    await runEnvironmentCommand(ok, view, 'restartAll');
    expect(order).toEqual(['stop db', 'start web']);

    const broken = session(async () => { throw new Error('stuck'); }, async () => undefined);
    await expect(runEnvironmentCommand(broken, view, 'restartAll')).rejects.toBeInstanceOf(AggregateError);
    expect(broken.startService).not.toHaveBeenCalled();
  });
});

describe('failureMessage', () => {
  it('joins the members of an AggregateError and reads a plain error or a value', () => {
    expect(failureMessage(new AggregateError([new Error('one'), new Error('two')], 'many'))).toBe('one; two');
    expect(failureMessage(new Error('plain'))).toBe('plain');
    expect(failureMessage('text')).toBe('text');
  });
});
