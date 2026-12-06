import { beforeEach, describe, expect, it, vi } from 'vitest';

const trigger = vi.hoisted(() => ({ triggerOperationFromScope: vi.fn(async () => undefined) }));
vi.mock('../operations/triggerOperation', () => trigger);

import { getApproval, listApprovals } from './approvalQueue';

const past = new Date(Date.now() - 60_000);
const future = new Date(Date.now() + 3_600_000);

function listDb(rows: unknown[]) {
  const chain: Record<string, unknown> = {};
  for (const m of ['select', 'from', 'leftJoin', 'where', 'orderBy']) chain[m] = () => chain;
  chain.limit = async () => rows;
  return chain as never;
}
function getDb(row: unknown) {
  const chain: Record<string, unknown> = {};
  for (const m of ['select', 'from']) chain[m] = () => chain;
  chain.where = async () => [row];
  return chain as never;
}

beforeEach(() => trigger.triggerOperationFromScope.mockClear());

describe('approval queue reads', () => {
  it('regression: a pending approval past its deadline lists as expired, and filters as expired, with no sweep having run', async () => {
    const rows = [
      { id: 'a', status: 'pending', expiresAt: past, actionType: 'x', requestedBy: 'u' },
      { id: 'b', status: 'pending', expiresAt: future, actionType: 'x', requestedBy: 'u' },
    ];
    const all = await listApprovals(listDb(rows), 1, 'u');
    expect(all.map((r) => [r.id, r.status])).toEqual([['a', 'expired'], ['b', 'pending']]);
    const expired = await listApprovals(listDb(rows), 1, 'u', { status: 'expired' });
    expect(expired.map((r) => r.id)).toEqual(['a']);
  });

  it('regression: a single approval past its deadline reads as expired', async () => {
    const row = await getApproval(getDb({ id: 'a', status: 'pending', expiresAt: past, actionType: 'x', requestedBy: 'u' }), 1, 'u', 'a');
    expect(row?.status).toBe('expired');
  });

  it('regression: a queue read lazily starts the approval-expiry operation to persist what readers already see', async () => {
    await listApprovals(listDb([]), 1, 'u');
    expect(trigger.triggerOperationFromScope).toHaveBeenCalledWith('approval-expiry');
  });
});
