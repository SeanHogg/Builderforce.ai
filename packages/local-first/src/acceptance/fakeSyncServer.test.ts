import { createConnection } from 'node:net';
import { expect, it } from 'vitest';
import { createHttpSyncTransport } from '../httpSyncTransport.js';
import type { SyncPushBatch } from '../sync.js';
import { startFakeSyncServer } from './fakeSyncServer.js';

it('records platform connections separately from legitimate sync traffic and replays event receipts', async () => {
  const server = await startFakeSyncServer();
  try {
    const destination = { kind: 'bound', tenantId: '1' } as const;
    const transport = createHttpSyncTransport({ baseUrl: server.baseUrl, fetch });
    const batch: SyncPushBatch = {
      batchId: 'one', protocolVersion: 1, deviceId: 'test', destination,
      events: [{
        eventId: 'offline-event', clientEntityId: 'offline-ticket', entityType: 'ticket', operation: 'create',
        destination, schemaVersion: 1, localSequence: 1, occurredAt: '2026-02-01T00:00:00.000Z', dependsOn: [],
        payload: { title: 'Offline ticket' },
      }],
    };
    expect(await transport.pull({ destination, limit: 2 })).toMatchObject({ records: [] });
    const [accepted] = await transport.push(batch);
    const [replayed] = await transport.push(batch);
    expect(accepted).toMatchObject({ status: 'accepted', syncId: 1, eventId: 'offline-event' });
    expect(replayed).toMatchObject({ status: 'duplicate', syncId: 1, eventId: 'offline-event' });
    expect(server.observed()).toEqual({ platformConnections: 0, syncPushes: 2 });

    await new Promise<void>((resolve, reject) => {
      const client = createConnection({ host: '127.0.0.1', port: server.recorderPorts[0]! });
      client.once('error', reject);
      client.once('close', () => resolve());
    });
    expect(server.observed()).toEqual({ platformConnections: 1, syncPushes: 2 });
  } finally {
    await server.close();
  }
});
