/**
 * The REAL web factory (`createLocalWorkManagement`) writes the same ticket record, create event and
 * dependencies as the shared repository the domain tool and the editor use (the package's own parity
 * test pins that side), including `chatClientId` / `taskType` and a decimal server project id.
 */
import { describe, expect, it } from 'vitest';
import { createLocalWorkRepository, createMemoryLocalFirstStore } from '@builderforce/local-first';
import { createLocalWorkManagement } from './workManagement';

const DEVICE = 'device-web';
const AT = '2026-12-08T00:00:00.000Z';

type Store = ReturnType<typeof createMemoryLocalFirstStore>;

async function shapeOf(store: Store) {
  const snap = await store.export();
  const ticket = snap.records.find((r) => r.entityType === 'ticket');
  const event = snap.events.find((e) => e.entityType === 'ticket');
  return { payload: ticket?.payload, destination: ticket?.destination, dependsOn: event?.dependsOn, operation: event?.operation };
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

describe('web local work factory parity', () => {
  it('regression: createLocalWorkManagement creates the same ticket as the shared repository (local project)', async () => {
    const web = createMemoryLocalFirstStore();
    const shared = createMemoryLocalFirstStore();
    const webWork = createLocalWorkManagement({ store: web, deviceId: DEVICE });
    const sharedWork = createLocalWorkRepository({ store: shared, deviceId: DEVICE });
    await webWork.createProject({ id: 'project-1', name: 'Board', occurredAt: AT });
    await sharedWork.createProject({ id: 'project-1', name: 'Board', occurredAt: AT });
    await webWork.createTicket(fields('project-1'));
    await sharedWork.createTicket(fields('project-1'));
    const [a, b] = [await shapeOf(shared), await shapeOf(web)];
    expect(b).toEqual(a);
    expect(a.payload).toMatchObject({ chatClientId: 'chat-1', taskType: 'epic' });
  });

  it('regression: a decimal (server) project id is accepted by the web factory exactly as by the shared repository', async () => {
    const web = createMemoryLocalFirstStore();
    const shared = createMemoryLocalFirstStore();
    await createLocalWorkManagement({ store: web, deviceId: DEVICE }).createTicket(fields('42'));
    await createLocalWorkRepository({ store: shared, deviceId: DEVICE }).createTicket(fields('42'));
    expect(await shapeOf(web)).toEqual(await shapeOf(shared));
  });
});
