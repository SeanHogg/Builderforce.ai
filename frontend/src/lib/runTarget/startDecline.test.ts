import { describe, expect, it } from 'vitest';
import { RuntimeInUse, RuntimeTaken } from '@/lib/browserRuntime/runtimeErrors';
import { closedLogStream, type RunTarget } from './runTarget';
import { startRun } from './runTargetRegistry';
import { startDecline } from './startDecline';

describe('startDecline', () => {
  it('regression: a runtime an agent works in, and one another run took, are declines by code, with no developer text', () => {
    expect(startDecline(new RuntimeInUse())).toEqual({ code: 'runtimeInUse' });
    expect(startDecline(new RuntimeTaken())).toEqual({ code: 'superseded' });
  });

  it('leaves anything else to its caller', () => {
    expect(startDecline(new Error('relay unreachable'))).toBeNull();
  });
});

it('regression: a target whose runtime is in use declines as that, and the next one is still tried', async () => {
  const target = (id: RunTarget['id'], start: RunTarget['start']): RunTarget => ({ id, startsOn: 'attach', accepts: () => ({ ok: true }), start });
  const session = {
    targetId: 'container' as const, services: () => [], url: () => undefined, logs: () => closedLogStream(),
    restart: async () => undefined, stop: async () => undefined, onState: () => () => undefined,
  };
  const outcome = await startRun(null, { projectId: '7', loadFiles: async () => ({ files: {}, unreadable: [] }) }, {
    targets: [target('browser', async () => { throw new RuntimeInUse(); }), target('container', async () => ({ ok: true, session }))],
  });
  expect(outcome).toMatchObject({ ok: true, declined: [{ targetId: 'browser', code: 'runtimeInUse' }] });
});
