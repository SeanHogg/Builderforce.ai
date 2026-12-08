import { beforeEach, describe, expect, it, vi } from 'vitest';

const h = vi.hoisted(() => ({
  settleSpan: vi.fn(),
  reported: [] as Array<{ error: unknown; ctx: { operation: string } }>,
}));
vi.mock('../credits/containerMinutesGate', () => ({ containerMinutesGate: { settleSpan: h.settleSpan, check: vi.fn() } }));
vi.mock('../observability/caughtErrorReporter', () => ({
  reportCaughtError: (error: unknown, ctx: { operation: string }) => { h.reported.push({ error, ctx }); },
}));
vi.mock('../../infrastructure/cache/readThroughCache', () => ({
  getOrSetCached: async (_env: unknown, _key: string, load: () => Promise<unknown>) => load(),
  invalidateCached: async () => {},
}));

import { recordContainerMinutes } from './containerMinutes';
import type { ContainerSpan } from './containerSpan';
import type { Db } from '../../infrastructure/database/connection';
import type { Env } from '../../env';

function fakeDb(insertReturns: Array<{ id: number }>) {
  return {
    select: () => ({ from: () => ({ where: () => ({ limit: async () => [{ tenantId: 9 }] }) }) }),
    insert: () => ({ values: () => ({ onConflictDoNothing: () => ({ returning: async () => insertReturns }) }) }),
  } as unknown as Db;
}

const span = (over: Partial<ContainerSpan> = {}): ContainerSpan => ({
  kind: 'agent', instance: 'exec:42', startedAtMs: 1_000, stoppedAtMs: 181_000, minutes: 3, ...over,
});
const env = {} as Env;

beforeEach(() => { h.settleSpan.mockReset(); h.reported.length = 0; });

describe('recordContainerMinutes overage', () => {
  it('regression: container overage debits credits — a recorded span is settled under its own reference', async () => {
    h.settleSpan.mockResolvedValue([]);
    const db = fakeDb([{ id: 1 }]);
    expect(await recordContainerMinutes(db, env, span())).toBe(true);
    expect(h.settleSpan).toHaveBeenCalledWith(db, env, { tenantId: 9, minutes: 3, spanReference: 'container:exec:42:1000' });
  });

  it('a redelivered stop (already recorded) is not settled twice', async () => {
    expect(await recordContainerMinutes(fakeDb([]), env, span())).toBe(false);
    expect(h.settleSpan).not.toHaveBeenCalled();
  });

  it('a container that belongs to no workspace settles nothing', async () => {
    const db = { select: () => ({ from: () => ({ where: () => ({ limit: async () => [] }) }) }) } as unknown as Db;
    expect(await recordContainerMinutes(db, env, span())).toBe(false);
    expect(h.settleSpan).not.toHaveBeenCalled();
  });

  it('a settlement failure is reported, and the span still counts as recorded', async () => {
    const failure = new Error('wallet down');
    h.settleSpan.mockRejectedValue(failure);
    expect(await recordContainerMinutes(fakeDb([{ id: 1 }]), env, span())).toBe(true);
    expect(h.reported).toEqual([{ error: failure, ctx: expect.objectContaining({ operation: 'settleOverage' }) }]);
  });
});
