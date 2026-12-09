import { describe, expect, it } from 'vitest';
import { executeDomainTool } from './localTools.js';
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
  const repo = createLocalWorkRepository({ store, deviceId: DEVICE });
  await repo.createProject({ id: 'project-1', name: 'Board', occurredAt: AT });
  await store.transact(async (tx) => {
    await tx.put(newLocalRecord({
      id: 'chat-1',
      entityType: 'chat',
      payload: { title: 'c' },
      deviceId: DEVICE,
      destination: { kind: 'unbound' },
      occurredAt: AT,
    } as never));
  });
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

describe('one local ticket writer', () => {
  it('regression: the domain tool and the repository the web and editor hosts construct write the same ticket', async () => {
    // Web (`createLocalWorkManagement`) and the editor (`clients/vscode/src/localWork/localWorkRepository`)
    // both build `createLocalWorkRepository` with ONLY store/device/destination — no host-specific flags.
    const web = createMemoryLocalFirstStore();
    await seed(web);
    await createLocalWorkRepository({ store: web, deviceId: DEVICE }).createTicket({ ...fields('project-1'), status: 'backlog' });

    const tool = createMemoryLocalFirstStore();
    await seed(tool);
    await executeDomainTool({
      capability: 'ticket-create',
      policyAllows: false,
      store: tool,
      deviceId: DEVICE,
      ...fields('project-1'),
    } as never);

    const [a, b] = [await shapeOf(web), await shapeOf(tool)];
    expect(b).toEqual(a);
    expect(a.payload).toMatchObject({ chatClientId: 'chat-1', taskType: 'epic', status: 'backlog' });
    expect(a.operation).toBe('create');
  });

  it('regression: a decimal (server) project id behaves identically on every host', async () => {
    const web = createMemoryLocalFirstStore();
    await createLocalWorkRepository({ store: web, deviceId: DEVICE }).createTicket({ ...fields('42'), status: 'backlog' });
    const tool = createMemoryLocalFirstStore();
    await executeDomainTool({
      capability: 'ticket-create',
      policyAllows: false,
      store: tool,
      deviceId: DEVICE,
      ...fields('42'),
    } as never);
    const [a, b] = [await shapeOf(web), await shapeOf(tool)];
    expect(b).toEqual(a);
    expect(a.payload).toMatchObject({ projectId: '42' });
  });
});
