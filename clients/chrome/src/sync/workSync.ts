import {
  chatTicketLinkId,
  createHttpSyncTransport,
  createLocalWorkRepository,
  createSyncCoordinator,
  destinationKey,
  isBindRefusal,
  journalWrite,
  newLocalRecord,
  parseSyncId,
  type EntityDestination,
  type LocalFirstStore,
  type PlatformPolicy,
  type SyncLease,
  type TicketValue,
} from '@builderforce/local-first';
import { tryDecodeJwtPayload } from '@builderforce/hs256-jwt';
import { createDevicePushGate } from '@builderforce/tenant-role';
import { createAuthenticatedFetch, type ApiFetch } from '../api/apiClient';
import type { Session } from '../auth/session';
import type { LocalChat, LocalTask, RovrRecords } from '../store/records';

interface WorkSyncDependencies {
  records: RovrRecords;
  store: LocalFirstStore;
  lease: SyncLease;
  deviceId(): Promise<string>;
  session: Session;
  policy: PlatformPolicy;
  baseUrl: string;
  fetch: ApiFetch;
  /** A best-effort step failed; the sync continues. The host reports it. */
  onError?(error: unknown, operation: string): void;
}

async function stageChat(store: LocalFirstStore, chat: LocalChat, destination: EntityDestination, deviceId: string): Promise<void> {
  await store.transact(async (tx) => {
    const existing = await tx.get('chat', chat.syncKey);
    if (existing) {
      if (destinationKey(existing.destination) !== destinationKey(destination)) throw new Error('parked: chat belongs to another account');
      return;
    }
    const record = newLocalRecord({
      id: chat.syncKey,
      entityType: 'chat',
      payload: {
        chat: {
          title: chat.title,
          mode: chat.mode ?? 'chat',
          originalRequest: chat.originalRequest,
          isArchived: chat.isArchived,
        },
        ...(chat.serverId ? { serverId: chat.serverId } : {}),
      },
      destination,
      deviceId,
      occurredAt: chat.createdAt,
    });
    await tx.put(record);
    await journalWrite(tx, record, 'create', { key: `rovr-chat:${record.id}` });
  });
}

/** The task as a local ticket, once: a replay finds the one it made before, and refuses one that went somewhere else. */
async function stageTicket(
  store: LocalFirstStore, { task, chatClientId, projectId }: { task: LocalTask; chatClientId: string; projectId: string },
  destination: EntityDestination, deviceId: string,
): Promise<void> {
  const existing = await store.read((tx) => tx.get<TicketValue>('ticket', task.id));
  if (!existing) {
    await createLocalWorkRepository({ store, deviceId, destination })
      .createTicket({ id: task.id, chatClientId, projectId, title: task.title, description: task.description, occurredAt: task.createdAt });
  } else if (destinationKey(existing.destination) !== destinationKey(destination) || existing.payload.projectId !== projectId) {
    throw new Error('parked: task replay already belongs to another destination');
  }
}

/** Replay new work through the shared protocol inside the existing per-chat outbox lane. */
export function createWorkSync(deps: WorkSyncDependencies) {
  const pushGate = createDevicePushGate();
  /** Rovr's work is chats and tickets, which only a role that may push everything sends. Read from the session token: no request of its own. */
  const permitFor = (token: string | null) => pushGate({ token, role: token ? tryDecodeJwtPayload<{ role?: string }>(token)?.role : undefined });
  return async (task: LocalTask, projectId: number, expectedScope: string | undefined): Promise<void> => {
    const { records, store, session, baseUrl } = deps;
    const chat = await records.getChat(task.chatId);
    if (!chat) throw Object.assign(new Error(`unknown local chat ${task.chatId}`), { status: 410 });
    const scope = session.scope();
    if (!scope || (expectedScope && scope !== expectedScope) || (chat.scope && chat.scope !== scope)) {
      throw new Error('parked: chat belongs to another workspace');
    }
    // The session may learn the account id during credential exchange after restart.
    if (!session.userId() && !await session.jwt()) throw new Error('parked: no platform session');
    const tenantId = session.tenantId();
    const accountId = session.userId();
    const key = await session.key();
    const checkIdentity = async () => {
      if (!key || key !== await session.key() || session.scope() !== scope || session.userId() !== accountId) {
        throw new Error('parked: platform account changed');
      }
    };
    if (tenantId === null || !accountId || (task.accountId && task.accountId !== accountId)) {
      throw new Error('parked: task belongs to another account');
    }
    await checkIdentity();
    // A role that may not push keeps the task queued on this device (not failed): the next worker boot asks again.
    // A denied `synchronize` asks the platform nothing, the token included.
    const token = deps.policy.allows('synchronize') ? await session.jwt() : null;
    const permit = permitFor(token);
    if (permit.scope !== 'all') return;
    const destination: EntityDestination = { kind: 'bound', platformInstance: baseUrl, tenantId: String(tenantId), accountId };
    const deviceId = await deps.deviceId();
    await stageChat(store, chat, destination, deviceId);
    await stageTicket(store, { task, chatClientId: chat.syncKey, projectId: String(projectId) }, destination, deviceId);
    const send = createAuthenticatedFetch({
      baseUrl, session,
      fetch: async (url, init) => {
        await checkIdentity();
        return deps.fetch(url, init);
      },
    });
    const transport = createHttpSyncTransport({
      baseUrl,
      fetch: (url, init) => send(url.slice(baseUrl.length), { ...init, asScope: scope }),
    });
    try {
      await createSyncCoordinator({ store, transport, policy: deps.policy, deviceId, lease: deps.lease })
        .synchronize(destination, { pull: false });
    } catch (error) {
      if (!isBindRefusal(error)) throw error;
      // The membership grants less than the token says: stop asking for as long as this token is the session's.
      permit.refused();
      deps.onError?.(error, 'sync.pushRefused');
      return;
    }

    const ids = await store.read(async (tx) => {
      const chatMapping = await tx.mapping('chat', chat.syncKey, destination);
      const taskMapping = await tx.mapping('ticket', task.id, destination);
      const link = await tx.mapping('chat-ticket-link', chatTicketLinkId(chat.syncKey, task.id), destination);
      return { chat: parseSyncId(chatMapping?.syncId), task: parseSyncId(taskMapping?.syncId), link: parseSyncId(link?.syncId) };
    });
    if (ids.chat && chat.serverId !== Number(ids.chat)) {
      await records.updateChat(chat.id, { serverId: Number(ids.chat) });
      if (chat.memoryEnabled === false) {
        await send(`/api/brain/chats/${ids.chat}`, {
          method: 'PATCH', json: { memoryEnabled: false }, asScope: scope,
        }).catch((error: unknown) => deps.onError?.(error, 'sync.chatMemoryFlag'));
      }
    }
    if (!ids.chat || !ids.task || !ids.link) throw new Error('Rovr work sync is awaiting chat, task and link receipts');
    await records.putTask({ ...task, projectId, serverTaskId: Number(ids.task), state: 'synced' });
  };
}
