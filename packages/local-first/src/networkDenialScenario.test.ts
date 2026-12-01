import { describe, expect, it } from 'vitest';
import { createLocalWork } from './localWork.js';
import { NETWORK_DENIAL_HOSTS, runNetworkDenialScenario, type NetworkDenialDriver, type NetworkDenialHost } from './networkDenialScenario.js';
import { createPlatformPolicy } from './policy.js';
import { createMemoryLocalFirstStore, newLocalRecord } from './store.js';
import { createSyncCoordinator } from './sync.js';
import type { EntityDestination } from './records.js';
import { bindWorkForSync } from './workBinding.js';

/** The in-process driver crosses the shared journal and coordinator, never the network. */
function memoryDriver(host: NetworkDenialHost, injection: 'none' | 'attempt' | 'connection' = 'none'): NetworkDenialDriver {
  let store = createMemoryLocalFirstStore();
  const policy = createPlatformPolicy();
  const deviceId = `device-${host}`;
  const destination: EntityDestination = { kind: 'bound', tenantId: '1', projectId: '2' };
  let platformConnections = 0;
  let attempted = 0;
  let syncPushes = 0;

  return {
    host,
    async boot() {},
    async act() {
      const work = createLocalWork(store);
      const project = await work.createProject({ name: 'Local project', deviceId });
      const ticket = await work.createTicket({ projectId: project.id, title: 'Local ticket', deviceId });
      const chat = newLocalRecord({ entityType: 'chat', id: crypto.randomUUID(), payload: { ticketId: ticket.id }, deviceId, destination });
      await store.transact(async (tx) => {
        await tx.put(chat);
        await tx.append({ entityType: 'chat', clientEntityId: chat.id, operation: 'create', destination,
          occurredAt: chat.occurredAt, schemaVersion: chat.schemaVersion, dependsOn: [], payload: chat.payload });
      });
      if (injection === 'attempt') attempted++;
      if (injection === 'connection') platformConnections++;
      return { ticketId: ticket.id, chatId: chat.id };
    },
    async restart() {
      store = createMemoryLocalFirstStore(JSON.parse(JSON.stringify(await store.export())));
    },
    async read(identity) {
      return store.read(async (tx) => {
        const ticket = await tx.get('ticket', identity.ticketId);
        const chat = await tx.get<{ ticketId: string }>('chat', identity.chatId);
        const pending = await tx.pending();
        return {
          ticketId: ticket?.id ?? '',
          chatId: chat?.payload.ticketId === ticket?.id ? chat?.id ?? '' : '',
          status: pending.some((event) => event.clientEntityId === ticket?.id) ? 'pending' : 'synced',
        };
      });
    },
    async account() { return { attempted }; },
    async observed() { return { platformConnections, syncPushes }; },
    async grant() {
      policy.set({ synchronize: true });
      await bindWorkForSync(store, deviceId, destination);
      const coordinator = createSyncCoordinator({
        policy,
        store,
        deviceId,
        lease: { run: async (_owner, work) => work() },
        transport: {
          async push(batch) {
            syncPushes++;
            return batch.events.map((event) => ({
              eventId: event.eventId, entityType: event.entityType, clientEntityId: event.clientEntityId,
              status: 'accepted', receivedAt: event.occurredAt,
            }));
          },
          async pull() { return { records: [] }; },
        },
      });
      await coordinator.synchronize(destination);
    },
  };
}

describe('network-denial failure evidence', () => {
  it('regression: a post-grant violation names the unexpected requests, threshold unchanged', async () => {
    const driver = memoryDriver('rovr');
    const base = driver.observed.bind(driver);
    const grant = driver.grant.bind(driver);
    let granted = false;
    driver.grant = async (identity) => { await grant(identity); granted = true; };
    driver.observed = async () => {
      const seen = await base();
      return granted
        ? { ...seen, platformConnections: 2, unexpected: ['gateway GET builderforce.ai/gateway/x', 'recorder POST api.builderforce.ai/y'] }
        : seen;
    };
    const outcome = runNetworkDenialScenario(driver);
    await expect(outcome).rejects.toMatchObject({ host: 'rovr', phase: 'grant' });
    await expect(outcome).rejects.toThrow(
      'observed 2 unexpected platform connections: gateway GET builderforce.ai/gateway/x; recorder POST api.builderforce.ai/y',
    );
  });
});

describe.each(NETWORK_DENIAL_HOSTS)('network-denial acceptance contract (%s)', (host) => {
  it('restores local work and synchronizes one batch after the grant', async () => {
    await expect(runNetworkDenialScenario(memoryDriver(host))).resolves.toMatchObject({ status: 'synced' });
  });

  it('fails a platform attempt even if no connection got through', async () => {
    await expect(runNetworkDenialScenario(memoryDriver(host, 'attempt'))).rejects.toMatchObject({
      host, phase: 'act', evidence: 'attempted 1 platform requests',
    });
  });

  it('fails an observed connection even if the host account missed it', async () => {
    await expect(runNetworkDenialScenario(memoryDriver(host, 'connection'))).rejects.toMatchObject({
      host, phase: 'act', evidence: 'observed 1 platform connections',
    });
  });
});
