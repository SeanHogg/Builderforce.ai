import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Env } from '../../env';

const reportCaughtError = vi.fn();
vi.mock('../observability/caughtErrorReporter', () => ({ reportCaughtError: (...args: unknown[]) => reportCaughtError(...args) }));

const triggerOperation = vi.fn(() => Promise.resolve());
vi.mock('../operations/triggerOperation', () => ({ triggerOperation: (...args: unknown[]) => triggerOperation(...(args as [])) }));

import { notifyActivityRead, notifyActivityRecorded, onActivityRead, onActivityRecorded } from './activityHooks';
import { recordActivity, getActivityLog } from './activityLog';
import { registerActivityOperationHooks } from '../operations/activityOperationHooks';

const ENV = {} as Env;
const off: Array<() => void> = [];

beforeEach(() => {
  reportCaughtError.mockClear();
  triggerOperation.mockClear();
});
afterEach(() => {
  while (off.length) off.pop()?.();
});

describe('activityHooks', () => {
  it('notifies every registered recorded/read listener with the env, and only its own kind', () => {
    const recorded = vi.fn();
    const read = vi.fn();
    off.push(onActivityRecorded(recorded), onActivityRead(read));
    notifyActivityRecorded(ENV);
    expect(recorded).toHaveBeenCalledWith(ENV);
    expect(read).not.toHaveBeenCalled();
    notifyActivityRead(ENV);
    expect(read).toHaveBeenCalledWith(ENV);
  });

  it('does nothing with no listener registered', () => {
    expect(() => notifyActivityRecorded(ENV)).not.toThrow();
    expect(reportCaughtError).not.toHaveBeenCalled();
  });

  it('stops notifying after the returned unregister function runs', () => {
    const listener = vi.fn();
    onActivityRecorded(listener)();
    notifyActivityRecorded(ENV);
    expect(listener).not.toHaveBeenCalled();
  });

  it('reports a throwing listener and a rejecting listener, and still runs the rest', async () => {
    const after = vi.fn();
    off.push(
      onActivityRecorded(() => { throw new Error('sync boom'); }),
      onActivityRecorded(() => Promise.reject(new Error('async boom'))),
      onActivityRecorded(after),
    );
    notifyActivityRecorded(ENV);
    await Promise.resolve();
    await Promise.resolve();
    expect(after).toHaveBeenCalledOnce();
    expect(reportCaughtError).toHaveBeenCalledTimes(2);
  });
});

describe('activity log operation hooks', () => {
  const insertingDb = () => ({ insert: () => ({ values: () => Promise.resolve() }) }) as never;
  const input = {
    tenantId: 7, actor: { type: 'system', ref: null }, verb: 'task.created',
  } as never;

  it('regression: recordActivity still fires otel-audit-export once the API Worker registers its listeners', async () => {
    off.push(registerActivityOperationHooks());
    await recordActivity(ENV, insertingDb(), input);
    expect(triggerOperation).toHaveBeenCalledTimes(1);
    expect(triggerOperation).toHaveBeenCalledWith(ENV, undefined, 'otel-audit-export');
  });

  it('a Worker that registers no listener (the sites Worker) appends the row and triggers nothing', async () => {
    await recordActivity(ENV, insertingDb(), input);
    expect(triggerOperation).not.toHaveBeenCalled();
  });

  it('regression: reading the timeline still fires the lazy execution-lifecycle-outbox once registered', async () => {
    off.push(registerActivityOperationHooks());
    const chain: Record<string, unknown> = {
      from: () => chain, leftJoin: () => chain, where: () => chain, orderBy: () => chain, limit: () => chain,
      offset: () => Promise.resolve([]),
    };
    await getActivityLog(ENV, { select: () => chain } as never, 9001, {});
    expect(triggerOperation).toHaveBeenCalledWith(ENV, undefined, 'execution-lifecycle-outbox', 'lazy');
  });
});
