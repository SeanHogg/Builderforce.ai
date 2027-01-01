import { IDBFactory } from 'fake-indexeddb';
import { describe, expect, it, vi } from 'vitest';
import { createPlatformPolicy, type SyncPushBatch } from '@builderforce/local-first';
import { createIndexedDbLocalFirstStore, createIndexedDbSyncLease } from '@builderforce/local-first/indexed-db';
import { createMemoryOutboxStore, createOnlineSignal } from '@builderforce/write-outbox';
import { createApiClient, type ApiFetch } from '../api/apiClient';
import { createSession } from '../auth/session';
import { createMemoryKeyValue } from '../platform/keyValue';
import { createMemoryRecords, type LocalTask } from '../store/records';
import { createChatSync, type SyncItem } from './chatSync';
import { createWorkSync } from './workSync';

describe('Rovr work replay', () => {
  it('keeps the same task and chat on restart, then adopts canonical batch receipts before sending transcript rows', async () => {
    const baseUrl = 'https://gateway.example.test';
    const storage = createMemoryKeyValue({ 'session.key': 'fixture', 'session.tenantId': 7, 'session.userId': 'member' });
    const records = createMemoryRecords();
    const chat = await records.createChat('Plan the trip', 'tenant:7');
    const task: LocalTask = {
      id: crypto.randomUUID(), chatId: chat.id, title: 'Book flights', description: '',
      createdAt: chat.createdAt, state: 'queued', projectId: 42, replay: 'batch-v1', accountId: 'member',
    };
    await records.putTask(task);
    const paths: string[] = [];
    const batches: SyncPushBatch[] = [];
    const fetch: ApiFetch = async (url, init) => {
      const path = new URL(url).pathname;
      paths.push(path);
      if (path === '/api/auth/tenant-api-key-token') return Response.json({ token: 'authorized', tenantId: 7, userId: 'member' });
      if (path === '/api/brain/chats/101/messages') return Response.json({});
      if (path !== '/api/sync/v1/push') return Response.json({}, { status: 404 });
      expect(new Headers(init?.headers).get('authorization')).toBe('Bearer authorized');
      const batch = JSON.parse(String(init?.body)) as SyncPushBatch;
      batches.push(batch);
      const ids: Record<string, number> = { chat: 101, ticket: 102, 'chat-ticket-link': 103 };
      return Response.json({ receipts: batch.events.map((event) => ({
        eventId: event.eventId, entityType: event.entityType, clientEntityId: event.clientEntityId,
        status: 'accepted', receivedAt: chat.createdAt, syncId: ids[event.entityType], serverId: String(ids[event.entityType]), serverVersion: 1,
      })) });
    };
    const db = { indexedDB: new IDBFactory(), dbName: 'rovr-work-sync-test' };
    const outbox = createMemoryOutboxStore<SyncItem, number>();
    const boot = async (granted: boolean) => {
      const session = createSession({ storage, baseUrl, fetch, now: Date.now });
      await session.ready();
      const policy = createPlatformPolicy({ synchronize: granted });
      const replayTask = createWorkSync({
        records, store: createIndexedDbLocalFirstStore(db), lease: createIndexedDbSyncLease({ ...db, partition: 'worker-sync' }),
        deviceId: async () => 'test-rovr', session, policy, baseUrl, fetch,
      });
      return createChatSync({ api: createApiClient({ session, baseUrl, fetch }), records,
        store: outbox, online: createOnlineSignal(granted), scope: session.scope, taskProjectId: async () => 99, replayTask });
    };
    const denied = await boot(false);
    await denied.enqueueDurable(chat.id, { kind: 'task', taskId: task.id, projectId: 42 });
    await denied.flush();
    expect(paths).toEqual([]);
    expect(await records.getTask(task.id)).toEqual(task);
    denied.close();

    const granted = await boot(true);
    await granted.enqueueDurable(chat.id, { kind: 'message', row: { role: 'user', content: 'Thanks' } });
    await granted.flush();
    expect(paths).toEqual(['/api/auth/tenant-api-key-token', '/api/sync/v1/push', '/api/brain/chats/101/messages']);
    expect(batches).toHaveLength(1);
    expect(batches[0]?.events).toMatchObject([
      { entityType: 'chat', clientEntityId: chat.syncKey },
      { entityType: 'ticket', clientEntityId: task.id, payload: { projectId: '42', chatClientId: chat.syncKey } },
      { entityType: 'chat-ticket-link', payload: { chatClientId: chat.syncKey, ticketClientId: task.id } },
    ]);
    expect(await records.getTask(task.id)).toMatchObject({ id: task.id, chatId: chat.id, state: 'synced', serverTaskId: 102 });
    expect(await records.getChat(chat.id)).toMatchObject({ serverId: 101 });
    await granted.flush();
    expect(batches).toHaveLength(1);
    granted.close();
  });

  it('reports a failed memory-flag PATCH through onError and still marks the task synced', async () => {
    const baseUrl = 'https://gateway.example.test';
    const storage = createMemoryKeyValue({ 'session.key': 'fixture', 'session.tenantId': 7, 'session.userId': 'member' });
    const records = createMemoryRecords();
    const chat = await records.createChat('Private', 'tenant:7');
    await records.updateChat(chat.id, { memoryEnabled: false });
    const task: LocalTask = {
      id: crypto.randomUUID(), chatId: chat.id, title: 'Quiet', description: '',
      createdAt: chat.createdAt, state: 'queued', projectId: 42, replay: 'batch-v1', accountId: 'member',
    };
    await records.putTask(task);
    const down = new TypeError('network down');
    const fetch: ApiFetch = async (url, init) => {
      const path = new URL(url).pathname;
      if (path === '/api/auth/tenant-api-key-token') return Response.json({ token: 'authorized', tenantId: 7, userId: 'member' });
      if (path === '/api/brain/chats/201') throw down;
      const batch = JSON.parse(String(init?.body)) as SyncPushBatch;
      const ids: Record<string, number> = { chat: 201, ticket: 202, 'chat-ticket-link': 203 };
      return Response.json({ receipts: batch.events.map((event) => ({
        eventId: event.eventId, entityType: event.entityType, clientEntityId: event.clientEntityId,
        status: 'accepted', receivedAt: chat.createdAt, syncId: ids[event.entityType], serverId: String(ids[event.entityType]), serverVersion: 1,
      })) });
    };
    const db = { indexedDB: new IDBFactory(), dbName: 'rovr-work-sync-flag-test' };
    const session = createSession({ storage, baseUrl, fetch, now: Date.now });
    await session.ready();
    const onError = vi.fn();
    const replay = createWorkSync({
      records, store: createIndexedDbLocalFirstStore(db), lease: createIndexedDbSyncLease({ ...db, partition: 'worker-sync' }),
      deviceId: async () => 'test-rovr', session, policy: createPlatformPolicy({ synchronize: true }), baseUrl, fetch, onError,
    });
    await replay(task, 42, session.scope() ?? undefined);
    expect(onError).toHaveBeenCalledWith(expect.anything(), 'sync.chatMemoryFlag');
    expect(await records.getTask(task.id)).toMatchObject({ state: 'synced', serverTaskId: 202 });
  });

  const tokenFor = (role: string) => `h.${btoa(JSON.stringify({ role }))}.s`;
  const replay = async (role: string, pushStatus: number) => {
    const baseUrl = 'https://gateway.example.test';
    const storage = createMemoryKeyValue({ 'session.key': 'fixture', 'session.tenantId': 7, 'session.userId': 'member' });
    const records = createMemoryRecords();
    const chat = await records.createChat('Plan the trip', 'tenant:7');
    const task: LocalTask = {
      id: crypto.randomUUID(), chatId: chat.id, title: 'Book flights', description: '',
      createdAt: chat.createdAt, state: 'queued', projectId: 42, replay: 'batch-v1', accountId: 'member',
    };
    await records.putTask(task);
    let pushes = 0;
    const fetch: ApiFetch = async (url) => {
      if (new URL(url).pathname === '/api/auth/tenant-api-key-token') return Response.json({ token: tokenFor(role), tenantId: 7, userId: 'member' });
      pushes += 1;
      return Response.json({ error: 'destination_bind_forbidden' }, { status: pushStatus });
    };
    const session = createSession({ storage, baseUrl, fetch, now: Date.now });
    await session.ready();
    const db = { indexedDB: new IDBFactory(), dbName: 'rovr-work-sync-role' };
    const onError = vi.fn();
    const replayTask = createWorkSync({
      records, store: createIndexedDbLocalFirstStore(db), lease: createIndexedDbSyncLease({ ...db, partition: 'worker-sync' }),
      deviceId: async () => 'test-rovr', session, policy: createPlatformPolicy({ synchronize: true }), baseUrl, fetch, onError,
    });
    await replayTask(task, 42, 'tenant:7');
    await replayTask(task, 42, 'tenant:7');
    return { pushes, onError, state: (await records.getTask(task.id))?.state };
  };

  it('regression: a role that may not push sends nothing and keeps the task queued', async () => {
    expect(await replay('viewer', 403)).toMatchObject({ pushes: 0, state: 'queued' });
  });

  it('regression: a refused push is not repeated for the same token', async () => {
    const result = await replay('developer', 403);
    expect(result).toMatchObject({ pushes: 1, state: 'queued' });
    expect(result.onError).toHaveBeenCalledWith(expect.anything(), 'sync.pushRefused');
  });
});
