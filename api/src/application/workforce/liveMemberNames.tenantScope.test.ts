import { describe, expect, it } from 'vitest';
import { resolveLiveMemberNames } from './liveMemberNames';
import { capturingDb, filtersTenant } from '../../test/capturedWhere';

describe('resolveLiveMemberNames tenant scope', () => {
  it('regression: cloud-agent and host-agent name lookups filter on the caller tenant', async () => {
    const { db, wheres } = capturingDb([]);
    await resolveLiveMemberNames(db, 9, [
      { memberKind: 'cloud_agent', memberRef: 'agent-1', memberName: 'Stored' },
      { memberKind: 'host_agent', memberRef: '4', memberName: 'Host' },
    ]);
    expect(wheres.some((w) => filtersTenant(w, 'ide_agents', 9))).toBe(true);
    expect(wheres.some((w) => filtersTenant(w, 'agent_hosts', 9))).toBe(true);
  });

  it('regression: the human name lookup is limited to active members of the caller tenant', async () => {
    const { db, wheres } = capturingDb([]);
    await resolveLiveMemberNames(db, 9, [{ memberKind: 'human', memberRef: 'foreign-user', memberName: 'Stored' }]);
    const w = wheres.find((x) => x.sql.includes('"tenant_members"."tenant_id" ='));
    expect(w).toBeDefined();
    expect(w?.params).toContain(9);
    expect(w?.sql).toContain('"tenant_members"."is_active" =');
  });

  it('regression: a foreign user id (no active membership row) keeps the stored name and leaks nothing', async () => {
    const { db } = capturingDb([]);
    const [m] = await resolveLiveMemberNames(db, 9, [{ memberKind: 'human', memberRef: 'foreign-user', memberName: 'Stored' }]);
    expect(m?.memberName).toBe('Stored');
  });

  it('regression: a row from another tenant cannot rename a member (stored name kept)', async () => {
    // The DB (filtered by tenant) returns nothing for another tenant's agent id.
    const { db } = capturingDb([]);
    const [m] = await resolveLiveMemberNames(db, 9, [{ memberKind: 'cloud_agent', memberRef: 'foreign', memberName: 'Stored' }]);
    expect(m?.memberName).toBe('Stored');
  });
});
