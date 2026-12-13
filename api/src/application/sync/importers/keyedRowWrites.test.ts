import { beforeEach, describe, expect, it, vi } from 'vitest';
import { projects } from '../../../infrastructure/database/schema';
import { ctx, dbOf, event, mapping } from './__fixtures__/importerHarness';

const reportCaughtError = vi.hoisted(() => vi.fn());
vi.mock('../../observability/caughtErrorReporter', () => ({ reportCaughtError }));

const { archiveMappedRow, keyedWriteFailure } = await import('./keyedRowWrites');

const failure = { source: 'importers/x.ts', conflictCode: 'x_key_conflict', failedCode: 'x_write_failed' };
const uniqueViolation = () => Object.assign(new Error('duplicate key value violates unique constraint "x_key"'), { code: '23505' });

beforeEach(() => reportCaughtError.mockReset());

describe('keyedWriteFailure', () => {
  it('answers a unique violation with the conflict code and reports nothing', () => {
    expect(keyedWriteFailure(uniqueViolation(), failure, 'createX')).toEqual({ status: 'rejected', detail: 'x_key_conflict' });
    expect(reportCaughtError).not.toHaveBeenCalled();
  });

  it('reports any other error and answers the failed code', () => {
    const error = new Error('connection reset');
    expect(keyedWriteFailure(error, failure, 'createX')).toEqual({ status: 'rejected', detail: 'x_write_failed' });
    expect(reportCaughtError).toHaveBeenCalledWith(error, { source: 'importers/x.ts', operation: 'createX' });
  });
});

describe('archiveMappedRow', () => {
  const tombstone = { archived: true };
  const spec = { table: projects, set: { archived: true }, tombstone, failure, operation: 'archiveX', notFoundCode: 'x_not_found' };
  const del = event({ entityType: 'project', operation: 'delete', baseVersion: 2, payload: tombstone });

  it('is gated: an unmapped entity is refused before any write', async () => {
    const tx = dbOf();
    expect(await archiveMappedRow(tx, del, ctx(), null, spec)).toEqual({ status: 'rejected', detail: 'entity_not_imported' });
    expect(tx.calls).toHaveLength(0);
  });

  it('refuses a mapped server id that is not a row key, without writing', async () => {
    const tx = dbOf();
    expect(await archiveMappedRow(tx, del, ctx(), mapping({ serverId: 'not-a-number', serverVersion: 2 }), spec))
      .toEqual({ status: 'rejected', detail: 'server_id_invalid' });
    expect(tx.calls).toHaveLength(0);
  });

  it('archives the row and acknowledges it with the tombstone and the next version', async () => {
    const tx = dbOf([[{ id: 42 }]]);
    const out = await archiveMappedRow(tx, del, ctx(), mapping({ serverId: '42', serverVersion: 2 }), spec);
    expect(out).toMatchObject({ status: 'applied', serverId: '42', serverVersion: 3, payload: tombstone });
    const write = tx.calls.find((call) => call.kind === 'update');
    expect(write?.payload).toMatchObject({ archived: true, updatedAt: ctx().now });
  });

  it('answers the not-found code when the row is gone', async () => {
    const tx = dbOf([[]]);
    expect(await archiveMappedRow(tx, del, ctx(), mapping({ serverId: '42', serverVersion: 2 }), spec))
      .toEqual({ status: 'rejected', detail: 'x_not_found' });
  });

  it('answers a failed write through keyedWriteFailure: unique violation = conflict, other = reported failure', async () => {
    expect(await archiveMappedRow(dbOf([uniqueViolation()]), del, ctx(), mapping({ serverId: '42', serverVersion: 2 }), spec))
      .toEqual({ status: 'rejected', detail: 'x_key_conflict' });
    const boom = new Error('boom');
    expect(await archiveMappedRow(dbOf([boom]), del, ctx(), mapping({ serverId: '42', serverVersion: 2 }), spec))
      .toEqual({ status: 'rejected', detail: 'x_write_failed' });
    expect(reportCaughtError).toHaveBeenCalledWith(boom, { source: 'importers/x.ts', operation: 'archiveX' });
  });
});
