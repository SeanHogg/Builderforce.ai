/**
 * What this covers: the package's `executeDomainTool` (the domain-tool path, through
 * `createLocalWork`) writes the SAME ticket record, create event, dependencies and chat link as a
 * `createLocalWorkRepository({ store, deviceId })` — the exact construction the editor
 * (`clients/vscode/src/localWork/localWorkRepository.ts` re-exports it) and the web factory
 * (`frontend/src/lib/localFirst/workManagement.ts`, covered by its own parity test in the frontend)
 * use, with no host-specific option. A decimal project id (a server reference) behaves the same
 * everywhere; before the `allowServerReferences` option was removed these diverged.
 */
import { describe, expect, it } from 'vitest';
import { executeDomainTool } from './localTools.js';
import { createLocalWork } from './localWork.js';
import { createLocalWorkRepository } from './localWorkRepository.js';
import { createMemoryLocalFirstStore, newLocalRecord } from './store.js';

const DEVICE = 'device-1';
const AT = '2026-12-08T00:00:00.000Z';

type Store = ReturnType<typeof createMemoryLocalFirstStore>;

async function shapeOf(store: Store) {
  const snap = await store.export();
  const ticket = snap.records.find((r) => r.entityType === 'ticket');
  const event = snap.events.find((e) => e.entityType === 'ticket');
  const link = snap.records.find((r) => r.entityType === 'chat-ticket-link');
  return {
    payload: ticket?.payload,
    destination: ticket?.destination,
    dependsOn: event?.dependsOn,
    operation: event?.operation,
    linked: Boolean(link),
  };
}

async function seed(store: Store): Promise<void> {
  await createLocalWorkRepository({ store, deviceId: DEVICE }).createProject({ id: 'project-1', name: 'Board', occurredAt: AT });
  await store.transact((tx) => tx.put(newLocalRecord({ id: 'chat-1', entityType: 'chat', payload: {}, deviceId: DEVICE, occurredAt: AT })));
}

const fields = (projectId: string) => ({
  projectId,
  title: 'Ship it',
  description: 'details',
  priority: 'high',
  taskType: 'epic' as const,
  chatClientId: 'chat-1',
  id: 'ticket-1',
  occurredAt: AT,
});

async function viaTool(store: Store, projectId: string): Promise<void> {
  await executeDomainTool({ capability: 'ticket-create', policyAllows: false, store, deviceId: DEVICE, ...fields(projectId) });
}

async function viaRepository(store: Store, projectId: string): Promise<void> {
  await createLocalWorkRepository({ store, deviceId: DEVICE }).createTicket({ ...fields(projectId), status: 'backlog' });
}

describe('one local ticket writer', () => {
  it('regression: the domain tool and the shared repository write the same ticket, event, dependencies and chat link', async () => {
    const tool = createMemoryLocalFirstStore();
    const repo = createMemoryLocalFirstStore();
    await seed(tool);
    await seed(repo);
    await viaTool(tool, 'project-1');
    await viaRepository(repo, 'project-1');
    const [a, b] = [await shapeOf(repo), await shapeOf(tool)];
    expect(b).toEqual(a);
    expect(a.payload).toMatchObject({ chatClientId: 'chat-1', taskType: 'epic', status: 'backlog' });
    expect(a.linked).toBe(true);
  });

  it('regression: a decimal (server) project id behaves identically on the domain tool and the repository', async () => {
    const tool = createMemoryLocalFirstStore();
    const repo = createMemoryLocalFirstStore();
    await viaTool(tool, '42');
    await viaRepository(repo, '42');
    const [a, b] = [await shapeOf(repo), await shapeOf(tool)];
    expect(b).toEqual(a);
    expect(a.payload).toMatchObject({ projectId: '42' });
  });

  it('regression: a local project may not take a decimal id (it would read as a server project reference)', async () => {
    const store = createMemoryLocalFirstStore();
    await expect(createLocalWork(store).createProject({ id: '42', name: 'Board', deviceId: DEVICE })).rejects.toThrow('local_id_is_server_reference');
    await expect(createLocalWorkRepository({ store, deviceId: DEVICE }).createProject({ id: '7', name: 'Board' })).rejects.toThrow();
    expect((await store.export()).records).toEqual([]);
  });

  it('regression: a local ticket may not take a decimal id (it would read as a server ticket reference)', async () => {
    const store = createMemoryLocalFirstStore();
    await seed(store);
    await expect(executeDomainTool({
      capability: 'ticket-create', policyAllows: false, store, deviceId: DEVICE, ...fields('project-1'), id: '77',
    })).rejects.toThrow('local_id_is_server_reference');
    expect((await shapeOf(store)).payload).toBeUndefined();
  });
});
