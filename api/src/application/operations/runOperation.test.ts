import { beforeEach, describe, expect, it, vi } from 'vitest';

const repo = vi.hoisted(() => ({
  startRun: vi.fn(),
  finishRun: vi.fn(),
  lastRunFor: vi.fn(),
  invalidateLastRuns: vi.fn(),
}));
const indicators = vi.hoisted(() => ({ clearPendingWork: vi.fn(), publishNextDue: vi.fn() }));

vi.mock('./operationRunsRepository', () => repo);
const summaries = vi.hoisted(() => ({ recordLastRunSummary: vi.fn() }));
vi.mock('./workIndicators', () => indicators);
vi.mock('./lastRunSummaries', () => summaries);
vi.mock('../runtime/cronControls', () => ({
  readCronControls: vi.fn(async () => ({})),
  cronSweepEnabled: (controls: Record<string, boolean>, key: string) => controls[key] !== false,
}));
vi.mock('../observability/caughtErrorReporter', () => ({ reportCaughtError: vi.fn() }));

import { runOperation } from './runOperation';
import type { OperationDef } from './operationRegistry';

const ENV = {} as never;
const DB = {} as never;

const def = (over: Partial<OperationDef> = {}): OperationDef => ({
  key: 'op', group: 'maintenance', mode: 'manual', description: 'x',
  run: vi.fn(async () => ({ summary: null, counts: { swept: 3, skipped: 0 }, detail: { raw: true } })),
  ...over,
});

beforeEach(() => {
  Object.values(repo).forEach((fn) => fn.mockReset());
  Object.values(indicators).forEach((fn) => fn.mockReset());
  repo.startRun.mockResolvedValue({ id: 'run-1' });
  repo.finishRun.mockResolvedValue(undefined);
  repo.invalidateLastRuns.mockResolvedValue(undefined);
  repo.lastRunFor.mockResolvedValue(null);
  indicators.publishNextDue.mockResolvedValue({});
  indicators.clearPendingWork.mockResolvedValue(undefined);
  vi.spyOn(console, 'log').mockClear().mockImplementation(() => {});
  vi.spyOn(console, 'error').mockClear().mockImplementation(() => {});
});

describe('runOperation', () => {
  it('records the run: start, finish with ok and the derived summary, then invalidates the page cache', async () => {
    const result = await runOperation(def(), { env: ENV, db: DB, actorUserId: 'u1', trigger: 'manual' });
    expect(result).toMatchObject({ key: 'op', ok: true, summary: 'swept=3' });
    expect(repo.startRun).toHaveBeenCalledWith(DB, expect.objectContaining({ key: 'op', actorUserId: 'u1', trigger: 'manual' }));
    expect(repo.finishRun).toHaveBeenCalledWith(DB, 'run-1', expect.objectContaining({ ok: true, summary: 'swept=3' }));
    expect(repo.invalidateLastRuns).toHaveBeenCalled();
  });

  it('copies the finished run to the KV last-run summary the Operations page reads', async () => {
    summaries.recordLastRunSummary.mockClear();
    await runOperation(def(), { env: ENV, db: DB, actorUserId: 'u1', trigger: 'manual' });
    expect(summaries.recordLastRunSummary).toHaveBeenCalledWith(ENV, DB, 'op', expect.objectContaining({
      ok: true, summary: 'swept=3', actorUserId: 'u1', trigger: 'manual',
    }));
  });

  it('logs ONE line in the [operations] form, never a [cron:x] tag', async () => {
    await runOperation(def(), { env: ENV, db: DB });
    const lines = (console.log as unknown as ReturnType<typeof vi.fn>).mock.calls.map((c) => String(c[0]));
    expect(lines).toHaveLength(1);
    expect(lines[0]).toMatch(/^\[operations\] op ok \d+ms swept=3$/);
    expect(lines[0]).not.toMatch(/\[cron:/);
  });

  it('turns a thrown failure into data: ok=false, the message as the summary, and no throw', async () => {
    const failing = def({ run: vi.fn(async () => { throw new Error('boom'); }) });
    const result = await runOperation(failing, { env: ENV, db: DB });
    expect(result).toMatchObject({ ok: false, summary: 'boom' });
    expect(repo.finishRun).toHaveBeenCalledWith(DB, 'run-1', expect.objectContaining({ ok: false, summary: 'boom' }));
    expect(console.error).toHaveBeenCalledTimes(1);
  });

  it('skips a disabled operation without running or recording it', async () => {
    const op = def();
    const result = await runOperation(op, { env: ENV, db: DB, controls: { op: false } });
    expect(result.skipped).toBe('disabled');
    expect(op.run).not.toHaveBeenCalled();
    expect(repo.startRun).not.toHaveBeenCalled();
  });

  it('skips an unavailable operation', async () => {
    const op = def({ available: () => false });
    const result = await runOperation(op, { env: ENV, db: DB });
    expect(result.skipped).toBe('unavailable');
    expect(op.run).not.toHaveBeenCalled();
  });

  it('skips after a failed predecessor when skipIfAfterFailed, and runs when the predecessor passed or never ran', async () => {
    const dependant = def({ key: 'dep', after: 'pre', skipIfAfterFailed: true });
    repo.lastRunFor.mockResolvedValueOnce({ ok: false });
    expect((await runOperation(dependant, { env: ENV, db: DB })).skipped).toBe('after_failed');
    expect(dependant.run).not.toHaveBeenCalled();

    repo.lastRunFor.mockResolvedValueOnce({ ok: true });
    expect((await runOperation(dependant, { env: ENV, db: DB })).skipped).toBeUndefined();
    repo.lastRunFor.mockResolvedValueOnce(null);
    expect((await runOperation(dependant, { env: ENV, db: DB })).skipped).toBeUndefined();
    expect(dependant.run).toHaveBeenCalledTimes(2);
  });

  it('runs a dependant whose predecessor failed when it did not ask to be skipped', async () => {
    const dependant = def({ key: 'dep', after: 'pre' });
    repo.lastRunFor.mockResolvedValue({ ok: false });
    expect((await runOperation(dependant, { env: ENV, db: DB })).skipped).toBeUndefined();
    expect(dependant.run).toHaveBeenCalled();
  });

  it('hands the sweep result back as `detail` for an in-process caller', async () => {
    expect((await runOperation(def(), { env: ENV, db: DB })).detail).toEqual({ raw: true });
  });

  it('throws only for an unknown key', async () => {
    await expect(runOperation('no-such-operation', { env: ENV, db: DB, defs: [def()] })).rejects.toThrow(/Unknown operation/);
  });

  it('still runs when recording the run fails', async () => {
    repo.startRun.mockRejectedValue(new Error('db down'));
    const result = await runOperation(def(), { env: ENV, db: DB });
    expect(result.ok).toBe(true);
    expect(repo.finishRun).not.toHaveBeenCalled();
  });

  it('republishes the due indicator after a due-group run and clears pending work', async () => {
    await runOperation(def({ group: 'due' }), { env: ENV, db: DB });
    expect(indicators.publishNextDue).toHaveBeenCalled();
    expect(indicators.clearPendingWork).toHaveBeenCalled();
  });

  it('leaves the due indicator and pending work alone for a manual maintenance run', async () => {
    await runOperation(def(), { env: ENV, db: DB });
    expect(indicators.publishNextDue).not.toHaveBeenCalled();
    expect(indicators.clearPendingWork).not.toHaveBeenCalled();
  });
});
