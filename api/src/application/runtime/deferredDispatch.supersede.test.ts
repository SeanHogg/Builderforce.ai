/**
 * Supersede identity for a kind without `supersedeKey`: the stored meta (jsonb, so undefined members are gone) and the
 * in-memory meta (which may carry an undefined member) must compare by the shared `canonicalJson`, never by raw shape.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { Db } from '../../infrastructure/database/connection';

vi.mock('./cloudToolEvents', () => ({ recordCloudToolEvent: async () => undefined }));
const reportCaughtError = vi.fn();
vi.mock('../observability/caughtErrorReporter', () => ({ reportCaughtError: (...a: unknown[]) => reportCaughtError(...a) }));

const onSuperseded = vi.fn(async (..._a: unknown[]) => undefined);
vi.mock('./deferredDispatchHandlers', () => ({
  DEFERRED_DISPATCH_HANDLERS: {
    validation: { onSuperseded: (...a: unknown[]) => onSuperseded(...a) },
    ci_autofix: {}, security: {}, incident: {},
  },
}));

import { parkDeferredDispatch } from './deferredDispatch';

/** A db already holding one unclaimed pending row whose meta is `storedMeta`, as read back from jsonb. */
function dbHolding(storedMeta: Record<string, unknown>): Db {
  return {
    select: () => ({ from: () => ({ where: () => ({ for: () => ({ limit: async () => [{ payload: { dispatchPayload: null, meta: storedMeta }, claimedAt: null }] }) }) }) }),
    insert: () => ({ values: () => ({ onConflictDoUpdate: async () => undefined }) }),
    execute: async () => undefined,
  } as unknown as Db;
}

beforeEach(() => { vi.clearAllMocks(); });

describe('parkDeferredDispatch supersede identity', () => {
  it('regression: a stored jsonb meta without the undefined member equals the in-memory meta that has it, so nothing is superseded', async () => {
    // jsonb drops `b: undefined`, so the stored row reads back as `{ a: 1 }`.
    await parkDeferredDispatch(dbHolding({ a: 1 }), { tenantId: 7, taskId: 42, kind: 'validation', submittedBy: 's', meta: { a: 1, b: undefined } });
    expect(onSuperseded).not.toHaveBeenCalled();
    expect(reportCaughtError).not.toHaveBeenCalledWith(expect.anything(), expect.objectContaining({ operation: 'parkDeferredDispatch' }));
  });

  it('a meta that really differs still supersedes the older row', async () => {
    await parkDeferredDispatch(dbHolding({ a: 1 }), { tenantId: 7, taskId: 42, kind: 'validation', submittedBy: 's', meta: { a: 1, b: 2 } });
    expect(onSuperseded).toHaveBeenCalledTimes(1);
  });
});
