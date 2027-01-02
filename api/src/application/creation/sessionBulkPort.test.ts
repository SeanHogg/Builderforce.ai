/** Many sessions in one request of the library: each goes through the use case of one alone, which is faked here. */
import { beforeEach, describe, expect, it, vi } from 'vitest';

const reported = vi.hoisted(() => vi.fn());
vi.mock('../observability/caughtErrorReporter', () => ({ reportCaughtError: reported }));

import { SESSION_BULK_MAX, SESSION_MERGE_MAX } from '@builderforce/creation-canvas-contract';
import { BULK_MAX } from '@builderforce/interaction-contract';
import { storageCapReachedError } from '../../domain/tenant/planLimitError';
import type { BulkPortContext } from '../collections/bulkEntityPorts';
import { createSessionBulkPort, type SessionBulkWork } from './sessionBulkPort';

const id = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
const work = { merge: vi.fn(), remove: vi.fn(), restore: vi.fn(), setArchived: vi.fn(), leftOut: vi.fn() };
const ctx: BulkPortContext = { tenantId: 9, actor: 'ann', db: {} as never, env: {} as never };
const ASKER = { tenantId: 9, userId: 'ann' };
const mergeSeveral: SessionBulkWork['mergeSeveral'] = (asker, target, act) => act((request) => work.merge(asker, target, request));
const requests = vi.fn();
const changeSeveral: SessionBulkWork['changeSeveral'] = (asker, act) => {
  requests();
  return act({
    remove: (of) => work.remove(asker, of), restore: (of) => work.restore(asker, of), setArchived: (of, archived) => work.setArchived(asker, of, archived),
  });
};
const port = createSessionBulkPort(() => () => ({ leftOut: work.leftOut, mergeSeveral, changeSeveral }));

beforeEach(() => { for (const call of [...Object.values(work), requests, reported]) call.mockReset(); });

describe('many sessions at once', () => {
  it('regression: each is deleted by the rules of one alone, and one that stays says why', async () => {
    work.remove.mockImplementation(async (_asker, of) => (of === id(2) ? { kind: 'refused', refusal: 'session_running' } : of === id(3) ? { kind: 'missing' } : { kind: 'deleted' }));
    expect(await port.delete!(ctx, [id(1), id(2), id(3), 'project:7'])).toEqual({
      succeeded: [id(1)],
      skipped: [{ id: id(2), reason: 'conflict' }, { id: id(3), reason: 'not_found' }, { id: 'project:7', reason: 'not_found' }],
    });
    expect(work.remove.mock.calls).toEqual([[ASKER, id(1)], [ASKER, id(2)], [ASKER, id(3)]]);
  });

  it('regression: one that fails does not hide what was done to the others', async () => {
    const broken = new Error('offline');
    work.remove.mockImplementation(async (_asker, of) => { if (of === id(1)) throw broken; return { kind: 'deleted' }; });
    expect(await port.delete!(ctx, [id(1), id(2)])).toEqual({ succeeded: [id(2)], skipped: [{ id: id(1), reason: 'conflict' }] });
    expect(reported).toHaveBeenCalledWith(broken, expect.anything());
  });

  it('regression: bringing back takes an archived one out of the archive, and a deleted one as it was', async () => {
    work.setArchived.mockImplementation(async (_asker, of) => (of === id(1) ? { kind: 'unarchived' } : { kind: 'missing' }));
    work.restore.mockResolvedValue({ kind: 'restored' });
    expect((await port.archive!(ctx, [id(1), id(2)], false)).succeeded).toEqual([id(1), id(2)]);
    expect(work.restore.mock.calls).toEqual([[ASKER, id(2)]]);
    work.setArchived.mockResolvedValue({ kind: 'missing' });
    expect((await port.archive!(ctx, [id(3)], true)).skipped).toEqual([{ id: id(3), reason: 'not_found' }]);
    expect(work.restore).toHaveBeenCalledTimes(1);
  });

  it('regression: one the plan has no room for says so, and they come back one after the other', async () => {
    let open = 0;
    work.setArchived.mockResolvedValue({ kind: 'missing' });
    work.restore.mockImplementation(async (_asker, of) => {
      expect(++open).toBe(1);
      await Promise.resolve();
      open -= 1;
      return of === id(1) ? { kind: 'restored' } : { kind: 'quota' };
    });
    expect(await port.archive!(ctx, [id(1), id(2)], false)).toEqual({ succeeded: [id(1)], skipped: [{ id: id(2), reason: 'limit' }] });
  });

  it('regression: a merge the storage has no room for says so, and is no fault', async () => {
    work.merge.mockImplementation(async (_asker, _target, { sourceSessionId }) => {
      if (sourceSessionId === id(3)) throw storageCapReachedError({ usedBytes: 2, capBytes: 1, plan: 'free' });
      return { kind: 'merged', mergeId: 'm' };
    });
    expect(await port.merge!(ctx, id(1), [id(2), id(3)], false)).toEqual({ succeeded: [id(2)], skipped: [{ id: id(3), reason: 'limit' }], mergeIds: ['m'] });
    expect(reported).not.toHaveBeenCalled();
  });

  it('regression: merges come one after the other, each named for taking it back', async () => {
    let open = 0;
    work.merge.mockImplementation(async (_asker, _target, { sourceSessionId }) => {
      expect(++open).toBe(1);
      await Promise.resolve();
      open -= 1;
      return sourceSessionId === id(3) ? { kind: 'refused', refusal: 'session_too_large', mergeId: 'no' } : { kind: 'merged', mergeId: `m-${sourceSessionId}` };
    });
    expect(await port.merge!(ctx, id(1), [id(2), id(3), id(4)], false)).toEqual({
      succeeded: [id(2), id(4)], skipped: [{ id: id(3), reason: 'conflict' }], mergeIds: [`m-${id(2)}`, `m-${id(4)}`],
    });
  });

  it('regression: all sessions of one request are one change, whose follow-up comes once', async () => {
    work.remove.mockResolvedValue({ kind: 'deleted' });
    await port.delete!(ctx, [id(1), id(2), id(3)]);
    expect(requests).toHaveBeenCalledTimes(1);
    work.setArchived.mockResolvedValue({ kind: 'archived' });
    await port.archive!(ctx, [id(1), id(2), id(3)], true);
    expect(requests).toHaveBeenCalledTimes(2);
  });

  it('regression: one request changes or merges as many sessions as the library offers, and no more', () => {
    expect(port.bulkMax).toBe(SESSION_BULK_MAX);
    expect(port.mergeMax).toBe(SESSION_MERGE_MAX);
    expect(SESSION_MERGE_MAX).toBeLessThan(BULK_MAX / 10);
  });

  it('regression: a dry run tells who would be left out, and does nothing', async () => {
    const bob = { id: 'bob', name: 'Bob' };
    work.leftOut.mockResolvedValue([bob]);
    expect(await port.merge!(ctx, id(1), [id(2), 'workflow:1'], true)).toMatchObject({ leftOut: [bob] });
    expect(work.leftOut).toHaveBeenCalledWith(ASKER, id(1), [id(2)]);
    await port.delete!({ ...ctx, dryRun: true }, [id(2)]);
    await port.archive!({ ...ctx, dryRun: true }, [id(2)], true);
    for (const call of [work.merge, work.remove, work.setArchived]) expect(call).not.toHaveBeenCalled();
  });
});
