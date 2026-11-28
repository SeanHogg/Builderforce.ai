import { createServer, type IncomingMessage, type ServerResponse } from 'node:http';
import { createServer as createTcpServer, type Server } from 'node:net';
import { HTTP_SYNC_PULL_PATH, HTTP_SYNC_PUSH_PATH } from '../httpSyncTransport.js';
import { SYNC_PROTOCOL_VERSION, type SyncPushBatch } from '../sync.js';
import type { SyncReceipt } from '../records.js';

const HOST = '127.0.0.1';

function listen(server: Server, port: number): Promise<number> {
  return new Promise((resolve, reject) => {
    server.once('error', reject);
    server.listen(port, HOST, () => {
      server.removeListener('error', reject);
      const address = server.address();
      if (!address || typeof address === 'string') return reject(new Error('recorder did not get a TCP port'));
      resolve(address.port);
    });
  });
}

function close(server: Server): Promise<void> {
  return new Promise((resolve, reject) => {
    server.close((error) => error ? reject(error) : resolve());
  });
}

async function readBatch(request: IncomingMessage): Promise<SyncPushBatch> {
  const parts: Buffer[] = [];
  let bytes = 0;
  for await (const chunk of request) {
    const part = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
    bytes += part.length;
    if (bytes > 1024 * 1024) throw new Error('sync request body too large');
    parts.push(part);
  }
  const value = JSON.parse(Buffer.concat(parts).toString('utf8')) as SyncPushBatch;
  if (value.protocolVersion !== SYNC_PROTOCOL_VERSION || typeof value.batchId !== 'string' || !Array.isArray(value.events)
    || value.events.length === 0 || value.events.some((event) => typeof event?.eventId !== 'string' || !event.clientEntityId || !event.entityType)) {
    throw new Error('invalid sync batch');
  }
  return value;
}

function reply(response: ServerResponse, code: number, payload: unknown): void {
  response.writeHead(code, { 'content-type': 'application/json' }).end(JSON.stringify(payload));
}

export interface FakeSyncServer {
  baseUrl: string;
  recorderPorts: readonly number[];
  requests(): ReadonlyArray<{ method: string; path: string }>;
  batches(): readonly SyncPushBatch[];
  observed(): { platformConnections: number; syncPushes: number };
  close(): Promise<void>;
}

/** Test endpoint and an independent TCP counter for platform hostnames mapped to loopback. */
export async function startFakeSyncServer(recorderPorts: readonly number[] = [0]): Promise<FakeSyncServer> {
  let platformConnections = 0;
  const requests: Array<{ method: string; path: string }> = [];
  const batches: SyncPushBatch[] = [];
  const accepted = new Map<string, SyncReceipt>();
  const mapped = new Map<string, number>();
  let nextId = 1;
  const server = createServer((request, response) => {
    const method = request.method ?? '';
    const path = request.url ?? '';
    requests.push({ method, path });
    if (method === 'POST' && path === HTTP_SYNC_PULL_PATH) {
      request.resume();
      return reply(response, 200, { records: [], cursor: 'offline-acceptance' });
    }
    if (method === 'POST' && path === HTTP_SYNC_PUSH_PATH) {
      void readBatch(request).then((batch) => {
        batches.push(batch);
        const receipts = batch.events.map((event): SyncReceipt => {
          const previous = accepted.get(event.eventId);
          if (previous) return { ...previous, status: 'duplicate' };
          const key = `${event.entityType}:${event.clientEntityId}`;
          const syncId = mapped.get(key) ?? nextId++;
          mapped.set(key, syncId);
          const result: SyncReceipt = { eventId: event.eventId, entityType: event.entityType, clientEntityId: event.clientEntityId,
            status: 'accepted', receivedAt: new Date().toISOString(), syncId, serverId: String(syncId), serverVersion: 1 };
          accepted.set(result.eventId, result);
          return result;
        });
        reply(response, 200, { receipts });
      }, () => reply(response, 400, { error: 'invalid_batch' }));
      return;
    }
    request.resume();
    reply(response, 404, { error: 'unknown_acceptance_route' });
  });
  const listeners: Server[] = [];
  try {
    const port = await listen(server, 0);
    const recorderAddresses: number[] = [];
    for (const requestedPort of recorderPorts) {
      const recorder = createTcpServer((socket) => {
        platformConnections++;
        socket.destroy();
      });
      recorderAddresses.push(await listen(recorder, requestedPort));
      listeners.push(recorder);
    }
    return {
      baseUrl: `http://${HOST}:${port}`,
      recorderPorts: recorderAddresses,
      requests: () => [...requests],
      batches: () => [...batches],
      observed: () => ({ platformConnections, syncPushes: requests.filter((row) => row.method === 'POST' && row.path === HTTP_SYNC_PUSH_PATH).length }),
      async close() {
        server.closeAllConnections();
        await Promise.all([close(server), ...listeners.map(close)]);
      },
    };
  } catch (error) {
    await Promise.allSettled([server, ...listeners].filter((instance) => instance.listening).map(close));
    throw error;
  }
}
