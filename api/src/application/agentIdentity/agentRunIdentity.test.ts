import { and, eq } from 'drizzle-orm';
import { expect, it, vi } from 'vitest';
import { agentCapabilityGrants, agentRunPrincipals, executionLimits, executions, projects, tasks, tenants } from '../../infrastructure/database/schema';
import { fullSchemaDatabase } from '../../test/pgliteSchema';
import { loadRunAdmission } from '../runtime/cloudAgent/runAdmission';
import { ensureAgentRunIdentity } from './agentRunIdentity';

it('reopens a durable binding in one read, honoring stored limits, tenant and grant scope', async () => {
  const { db, pg } = await fullSchemaDatabase();
  const [owner, other] = await db.insert(tenants).values([
    { name: 'Binding', slug: 'binding-owner' }, { name: 'Other', slug: 'binding-other' },
  ]).returning({ id: tenants.id });
  const tenantId = owner!.id;
  const [project] = await db.insert(projects).values({ tenantId, key: 'BIND', name: 'Binding' }).returning();
  const [task] = await db.insert(tasks).values({ tenantId, projectId: project!.id, key: 'BIND-1', title: 'Binding' }).returning();
  const [execution] = await db.insert(executions).values({ tenantId, taskId: task!.id, submittedBy: 'system:test' }).returning();
  const executionId = execution!.id;
  const args = { tenantId, executionId, issuedBy: 'test', capabilities: ['read', 'read'], limits: { maxFiles: 7 } };
  const first = await ensureAgentRunIdentity(db, args);
  expect(first.declaredLimits.maxFiles).toBe(7);
  const query = vi.spyOn(pg, 'query');
  try {
    const run = await loadRunAdmission(db, tenantId, executionId);
    expect(await ensureAgentRunIdentity(db, { ...args, run })).toEqual(first);
    await expect(ensureAgentRunIdentity(db, { ...args, run, tenantId: other!.id })).rejects.toThrow('did not match');
    await expect(ensureAgentRunIdentity(db, { ...args, run, executionId: executionId + 1 })).rejects.toThrow('did not match');
    expect(query).toHaveBeenCalledTimes(1);
    expect(query.mock.calls[0]![0]).toMatch(/^select /i);
  } finally {
    query.mockRestore();
  }
  const principalId = first.principalId;
  const limits = { maxFiles: null, maxRepositories: null, maxSpendMillicents: null };
  await db.update(executionLimits).set(limits).where(and(eq(executionLimits.tenantId, tenantId), eq(executionLimits.executionId, executionId)));
  await db.insert(agentCapabilityGrants).values({ tenantId, principalId, capability: 'write', resourcePattern: 'docs/*' });
  const expanded = { ...args, capabilities: ['read', 'write'] };
  expect((await ensureAgentRunIdentity(db, expanded)).declaredLimits).toEqual(limits);
  await ensureAgentRunIdentity(db, expanded);
  const grants = await db.select().from(agentCapabilityGrants).where(and(
    eq(agentCapabilityGrants.tenantId, tenantId), eq(agentCapabilityGrants.principalId, principalId),
  ));
  expect(grants.map(row => [row.capability, row.resourcePattern]).sort()).toEqual([['read', null], ['write', null], ['write', 'docs/*']]);
  await expect(ensureAgentRunIdentity(db, { ...args, tenantId: other!.id })).rejects.toThrow('execution principal');
  const [stored] = await db.select().from(agentRunPrincipals).where(and(
    eq(agentRunPrincipals.tenantId, tenantId), eq(agentRunPrincipals.executionId, executionId),
  ));
  expect(stored?.id).toBe(principalId);
}, 120_000);
