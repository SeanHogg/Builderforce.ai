import { describe, expect, it } from 'vitest';
import { fakeDb } from '../../../test/fakeDb';
import { listManagedAgentHostQueue } from './managedAgentHostQueue';

describe('listManagedAgentHostQueue', () => {
  it('adds the workspace name and add-on entitlement in one batched read', async () => {
    const db = fakeDb([
      [
        { id: 11, tenantId: 7, status: 'pending', agentHostName: 'build-1', region: 'us-east' },
        { id: 12, tenantId: 8, status: 'provisioning', agentHostName: 'build-2', region: 'eu-west' },
        { id: 13, tenantId: 7, status: 'active', agentHostName: 'build-3', region: 'us-east' },
      ],
      [
        { id: 7, name: 'Acme', value: { status: 'active', quantity: 2, monthlyCents: 4900 } },
        { id: 8, name: 'Globex', value: null },
      ],
    ]);
    const queue = await listManagedAgentHostQueue(db as never);
    expect(queue.map((row) => [row.id, row.tenantName, row.entitlementStatus, row.entitlementQuantity, row.monthlyCents])).toEqual([
      [11, 'Acme', 'active', 2, 4900],
      [12, 'Globex', 'none', 0, null],
      [13, 'Acme', 'active', 2, 4900],
    ]);
    expect(db.calls).toHaveLength(2);
  });

  it('reads nothing more for an empty queue', async () => {
    const db = fakeDb([[]]);
    expect(await listManagedAgentHostQueue(db as never, 'pending')).toEqual([]);
    expect(db.calls).toHaveLength(1);
  });
});
