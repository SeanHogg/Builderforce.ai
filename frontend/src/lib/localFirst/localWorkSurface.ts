import {
  bindWorkForSync,
  deriveRecordSyncStatus,
  destinationKey,
  hasServerMapping,
  type EntityDestination,
  type LocalProject,
  type LocalWorkTicket,
} from '@builderforce/local-first';
import { getAuthHeaders } from '../apiClient';
import { API_ORIGIN } from '../apiOrigin';
import { getStoredTenant, getStoredTenantToken, getStoredUser } from '../auth';
import { webInferencePolicyFor, webPlatformPolicy, webSignedIn } from './platformPolicy';
import type { LocalWorkManagementBoot } from './workManagementBoot';
import { createWebSyncDriver } from './webSyncDriver';

type Runtime = Required<Pick<LocalWorkManagementBoot, 'store' | 'work'>> & Pick<LocalWorkManagementBoot, 'deviceId'>;
type Destination = Extract<EntityDestination, { kind: 'bound' }>;

function accountDestination(): Destination | undefined {
  const user = getStoredUser();
  const tenant = getStoredTenant();
  if (!user?.id || !tenant?.id || !getStoredTenantToken()) return undefined;
  return { kind: 'bound', platformInstance: API_ORIGIN, accountId: String(user.id), tenantId: String(tenant.id) };
}

export function canSyncDeviceWork(): boolean {
  return !!accountDestination() && webInferencePolicyFor(webSignedIn()).snapshot.synchronize;
}

function visibleInAccount(destination: EntityDestination): boolean {
  const current = accountDestination();
  return destination.kind === 'unbound' || (!!current && destinationKey(current) === destinationKey(destination));
}

export interface DeviceTicketRow {
  ticket: LocalWorkTicket;
  status: ReturnType<typeof deriveRecordSyncStatus>;
}

export async function readDeviceWork(runtime: Runtime): Promise<{ projects: LocalProject[]; tickets: DeviceTicketRow[] }> {
  const [projects, tickets, view] = await Promise.all([
    runtime.work.listProjects(), runtime.work.listTickets(), runtime.store.export(),
  ]);
  return {
    projects: projects.filter((project) => visibleInAccount(project.destination)),
    tickets: tickets.filter((ticket) => visibleInAccount(ticket.destination)).map((ticket) => ({
      ticket,
      status: deriveRecordSyncStatus({ record: ticket, events: view.events, receipts: view.receipts, conflicts: view.conflicts, mapped: hasServerMapping(ticket, view.mappings) }),
    })),
  };
}

export async function createDeviceTicketWithChat(runtime: Runtime, project: LocalProject, title: string, summarizeUnavailable: string) {
  if (!visibleInAccount(project.destination)) throw new Error('work_destination_changed');
  const { createLocalBrainPersistence } = await import('@seanhogg/builderforce-brain-embedded');
  const chats = createLocalBrainPersistence({
    store: runtime.store, deviceId: runtime.deviceId, destination: project.destination, summarizeUnavailable,
  });
  const chat = await chats.createChat({ title, mode: 'work' });
  if (!chat.clientId) throw new Error('work_chat_client_id_required');
  try {
    return await runtime.work.createTicket({ title, projectId: project.id, chatClientId: chat.clientId, destination: project.destination });
  } catch (error) {
    await chats.deleteChat?.(chat.id).catch(() => undefined);
    throw error;
  }
}

/** Explicitly adopt this device's unbound work, then run the existing guarded sync driver. */
export async function syncDeviceWork(runtime: Runtime): Promise<boolean> {
  const destination = accountDestination();
  if (!destination || !canSyncDeviceWork() || !webPlatformPolicy().allows('synchronize')) return false;
  const sameAccount = () => {
    const active = accountDestination();
    return !!active && destinationKey(active) === destinationKey(destination);
  };
  const { bindChatHistoryForSync } = await import('@seanhogg/builderforce-brain-embedded');
  if (!sameAccount()) return false;
  await bindChatHistoryForSync(runtime.store, runtime.deviceId, destination);
  if (!sameAccount()) return false;
  await bindWorkForSync(runtime.store, runtime.deviceId, destination);
  const driver = createWebSyncDriver({
    store: runtime.store,
    deviceId: runtime.deviceId,
    destination: () => sameAccount() ? destination : { kind: 'unbound' },
    headers: () => {
      if (!sameAccount()) throw new Error('work_destination_changed');
      const headers = getAuthHeaders();
      delete headers['X-Emulation-Token'];
      return headers;
    },
  });
  const status = await driver.syncNow();
  return status.state === 'idle' && status.pending === 0;
}
