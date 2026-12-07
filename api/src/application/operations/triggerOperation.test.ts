import { beforeEach, describe, expect, it, vi } from 'vitest';

const run = vi.hoisted(() => ({ runOperation: vi.fn(async () => ({ ok: true })) }));
const lastRuns = vi.hoisted(() => ({ readLastRuns: vi.fn(async () => new Map<string, { startedAt: string }>()) }));

vi.mock('./runOperation', () => run);
vi.mock('./operationRunsRepository', () => lastRuns);
// The real registry imports every sweep; the throttle only reads each operation's declared window.
vi.mock('./operationRegistry', () => ({ findOperation: (key: string) => (key === 'cost-alerts' ? { minIntervalMs: 60_000 } : { key }) }));
vi.mock('../../infrastructure/database/connection', () => ({ buildDatabase: () => ({ db: true }) }));
vi.mock('../observability/caughtErrorReporter', () => ({ reportCaughtError: vi.fn() }));

import { isThrottled, runInsideOperation, triggerOperation } from './triggerOperation';

const env = { NEON_DATABASE_URL: 'postgres://x' } as never;

beforeEach(() => {
  run.runOperation.mockClear();
  lastRuns.readLastRuns.mockReset();
  lastRuns.readLastRuns.mockResolvedValue(new Map());
});

describe('triggerOperation', () => {
  it('runs each key with the trigger on one database client and attaches the work to waitUntil', async () => {
    const waitUntil = vi.fn();
    await triggerOperation(env, { waitUntil }, ['wf-gate', 'manager'], 'event');
    expect(waitUntil).toHaveBeenCalledTimes(1);
    expect(run.runOperation.mock.calls.map((c) => (c as unknown[])[0])).toEqual(['wf-gate', 'manager']);
    expect(run.runOperation).toHaveBeenCalledWith('wf-gate', expect.objectContaining({ trigger: 'event' }));
  });

  it('does nothing without a database binding', async () => {
    await triggerOperation({} as never, undefined, 'wf-gate');
    expect(run.runOperation).not.toHaveBeenCalled();
  });

  it('regression: an operation never restarts itself from inside its own body, but may start another', async () => {
    await runInsideOperation('wf-gate', () => triggerOperation(env, undefined, ['wf-gate', 'manager']));
    expect(run.runOperation.mock.calls.map((c) => (c as unknown[])[0])).toEqual(['manager']);
  });

  it('regression: a burst inside the operation\'s minIntervalMs window is dropped', async () => {
    lastRuns.readLastRuns.mockResolvedValue(new Map([['cost-alerts', { startedAt: new Date().toISOString() }]]));
    await triggerOperation(env, undefined, 'cost-alerts');
    expect(run.runOperation).not.toHaveBeenCalled();
  });
});

describe('isThrottled', () => {
  it('throttles only inside the window and never a never-run operation', () => {
    const now = Date.parse('2026-01-01T01:00:00Z');
    expect(isThrottled(60_000, '2026-01-01T00:59:30Z', now)).toBe(true);
    expect(isThrottled(60_000, '2026-01-01T00:58:00Z', now)).toBe(false);
    expect(isThrottled(60_000, undefined, now)).toBe(false);
    expect(isThrottled(undefined, '2026-01-01T00:59:59Z', now)).toBe(false);
  });
});
