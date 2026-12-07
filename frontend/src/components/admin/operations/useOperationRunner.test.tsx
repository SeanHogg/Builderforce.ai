import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { act, renderHook } from '@testing-library/react';
import { operationsApi, type OperationRunResult, type OperationView } from './operationsClient';
import { orderForRun, useOperationRunner } from './useOperationRunner';

/** Copy is the passthrough key under the global next-intl mock (src/test/setup.ts). */
const confirmSpy = vi.fn();
vi.mock('@/components/ConfirmProvider', () => ({ useConfirm: () => confirmSpy }));

const op = (key: string, over: Partial<OperationView> = {}): OperationView => ({
  key,
  group: 'maintenance',
  mode: 'manual',
  after: null,
  skipIfAfterFailed: false,
  dispatches: false,
  available: true,
  enabled: true,
  staleAfterMs: null,
  stale: false,
  lastRun: null,
  ...over,
});

const result = (key: string, over: Partial<OperationRunResult> = {}): OperationRunResult => ({
  key,
  ok: true,
  summary: null,
  startedAt: '2026-12-06T10:00:00.000Z',
  finishedAt: '2026-12-06T10:00:01.000Z',
  durationMs: 1000,
  ...over,
});

describe('orderForRun', () => {
  it('places a predecessor before its dependant regardless of input order', () => {
    const ordered = orderForRun([op('db-pressure', { after: 'db-vacuum' }), op('db-vacuum', { after: 'retention' }), op('retention')]);
    expect(ordered.map((o) => o.key)).toEqual(['retention', 'db-vacuum', 'db-pressure']);
  });

  it('ignores a predecessor outside the set and keeps registry order', () => {
    const ordered = orderForRun([op('b', { after: 'elsewhere' }), op('a')]);
    expect(ordered.map((o) => o.key)).toEqual(['b', 'a']);
  });

  it('does not loop on a cycle', () => {
    const ordered = orderForRun([op('a', { after: 'b' }), op('b', { after: 'a' })]);
    expect(ordered).toHaveLength(2);
  });
});

describe('useOperationRunner', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    confirmSpy.mockReset();
  });
  afterEach(() => { vi.restoreAllMocks(); });

  it('runs one request per operation, in after order, and reports each as done', async () => {
    const run = vi.spyOn(operationsApi, 'run').mockImplementation(async (key) => result(key, { summary: `ran ${key}` }));
    const onSettled = vi.fn();
    const { result: hook } = renderHook(() => useOperationRunner({ onSettled }));

    await act(async () => { await hook.current.runMany([op('db-vacuum', { after: 'retention' }), op('retention')], 'Maintenance'); });

    expect(run.mock.calls.map((c) => c[0])).toEqual(['retention', 'db-vacuum']);
    expect(run.mock.calls[0][1]).toEqual({ trigger: 'group' });
    expect(hook.current.progress.retention).toEqual({ status: 'ok', detail: 'ran retention' });
    expect(hook.current.progress['db-vacuum'].status).toBe('ok');
    expect(onSettled).toHaveBeenCalledTimes(1);
  });

  it('skips a dependant when its predecessor failed and it asked to be skipped', async () => {
    const run = vi.spyOn(operationsApi, 'run').mockImplementation(async (key) => result(key, { ok: key !== 'retention', summary: 'x' }));
    const { result: hook } = renderHook(() => useOperationRunner());

    await act(async () => {
      await hook.current.runMany([
        op('retention'),
        op('db-vacuum', { after: 'retention', skipIfAfterFailed: true }),
        op('db-reclaim', { after: 'retention' }),
      ], 'Maintenance');
    });

    expect(run.mock.calls.map((c) => c[0])).toEqual(['retention', 'db-reclaim']);
    expect(hook.current.progress.retention.status).toBe('failed');
    expect(hook.current.progress['db-vacuum'].status).toBe('skipped');
    expect(hook.current.progress['db-reclaim'].status).toBe('ok');
  });

  it('isolates a thrown failure to its own row and carries on', async () => {
    const run = vi.spyOn(operationsApi, 'run').mockImplementation(async (key) => {
      if (key === 'a') throw new Error('boom');
      return result(key);
    });
    const { result: hook } = renderHook(() => useOperationRunner());

    await act(async () => { await hook.current.runMany([op('a'), op('b')], 'Maintenance'); });

    expect(run).toHaveBeenCalledTimes(2);
    expect(hook.current.progress.a).toEqual({ status: 'failed', detail: 'boom' });
    expect(hook.current.progress.b.status).toBe('ok');
  });

  it('does not call a disabled or unavailable operation', async () => {
    const run = vi.spyOn(operationsApi, 'run').mockImplementation(async (key) => result(key));
    const { result: hook } = renderHook(() => useOperationRunner());

    await act(async () => { await hook.current.runMany([op('off', { enabled: false }), op('gone', { available: false }), op('live')], 'x'); });

    expect(run.mock.calls.map((c) => c[0])).toEqual(['live']);
    expect(hook.current.progress.off.status).toBe('skipped');
    expect(hook.current.progress.gone.status).toBe('skipped');
  });

  it('confirms once before a run that dispatches, and sends confirm:true', async () => {
    confirmSpy.mockResolvedValue(true);
    const run = vi.spyOn(operationsApi, 'run').mockImplementation(async (key) => result(key));
    const { result: hook } = renderHook(() => useOperationRunner());

    await act(async () => {
      await hook.current.runMany([op('validator', { dispatches: true }), op('security', { dispatches: true })], 'Agents');
    });

    expect(confirmSpy).toHaveBeenCalledTimes(1);
    expect(run.mock.calls.every((c) => (c[1] as { confirm?: boolean }).confirm === true)).toBe(true);
  });

  it('runs nothing when the operator declines the confirmation', async () => {
    confirmSpy.mockResolvedValue(false);
    const run = vi.spyOn(operationsApi, 'run').mockImplementation(async (key) => result(key));
    const { result: hook } = renderHook(() => useOperationRunner());

    await act(async () => { await hook.current.runOne(op('validator', { dispatches: true })); });

    expect(run).not.toHaveBeenCalled();
    expect(hook.current.running).toBe(false);
  });

  it('does not ask for confirmation when nothing dispatches', async () => {
    vi.spyOn(operationsApi, 'run').mockImplementation(async (key) => result(key));
    const { result: hook } = renderHook(() => useOperationRunner());

    await act(async () => { await hook.current.runOne(op('retention')); });

    expect(confirmSpy).not.toHaveBeenCalled();
  });
});
