import { describe, expect, it } from 'vitest';
import { createDrizzleStore } from './drizzleStore';
import type { UpsertTaskInput } from './SyncEngine';
import { capturingDb, filtersTenant } from '../../test/capturedWhere';

describe('drizzleStore.upsertTask tenant scope', () => {
  it('regression: updating an existing task filters on the connection tenant, so another tenant\'s task id is untouched', async () => {
    const { db, wheres } = capturingDb([]);
    const store = createDrizzleStore(db);
    const id = await store.upsertTask({
      tenantId: 9, existingTaskId: 55, title: 't', description: 'd', provider: 'jira',
    } as unknown as UpsertTaskInput);
    expect(id).toBe(55);
    expect(wheres).toHaveLength(1);
    expect(filtersTenant(wheres[0]!, 'tasks', 9)).toBe(true);
  });
});
