import { describe, expect, it } from 'vitest';
import { reapStaleManagerRunTasks } from './ManagerService';
import { capturingDb, filtersTenant } from '../../test/capturedWhere';

describe('reapStaleManagerRunTasks tenant scope', () => {
  it('regression: the BLOCKED update filters on the caller tenant, not just the project id', async () => {
    const { db, wheres } = capturingDb([{ id: 1 }]);
    const closed = await reapStaleManagerRunTasks(db, { tenantId: 9, projectId: 3, olderThanMs: 0 });
    expect(closed).toBe(1);
    expect(wheres).toHaveLength(1);
    expect(filtersTenant(wheres[0]!, 'tasks', 9)).toBe(true);
  });
});
