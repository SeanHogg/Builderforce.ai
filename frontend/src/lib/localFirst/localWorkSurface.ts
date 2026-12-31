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
import { recordedFailure } from '../reportError';
import { getStoredTenant, getStoredTenantToken, getStoredUser } from '../auth';
import { webInferencePolicyFor, webPlatformPolicy, webSignedIn } from './platformPolicy';
import { tenantIdFromToken } from '../tokenClaims';
import { mayPushDeviceWork } from './syncPushRole';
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

/** Signed in to a workspace whose role may not push: Sync keeps the work for this account, and the page names the role. */
export function deviceWorkNeedsRole(): boolean {
  return !!accountDestination() && !mayPushDeviceWork();
}

export function hasDeviceWorkAccount(): boolean {
  return !!accountDestination();
}

function visibleInAccount(destination: EntityDestination, current: Destination | undefined): boolean {
  return destination.kind === 'unbound' || (!!current && destinationKey(current) === destinationKey(destination));
}

export interface DeviceTicketRow {
  ticket: LocalWorkTicket;
  status: Exclude<ReturnType<typeof deriveRecordSyncStatus>, 'local' | 'syncing'> | 'pending';
}

export async function readDeviceWork(runtime: Runtime): Promise<{ projects: LocalProject[]; tickets: DeviceTicketRow[] }> {
  const view = await runtime.store.export();
  const account = accountDestination();
  const visible = view.records.filter((record) => !record.deletedAt && visibleInAccount(record.destination, account));
  const projects = visible.filter((record): record is LocalProject => record.entityType === 'project');
  const tickets = visible.filter((record): record is LocalWorkTicket => record.entityType === 'ticket');
  return {
    projects,
    tickets: tickets.filter((ticket) => !ticket.payload.archived).map((ticket) => {
      const status = deriveRecordSyncStatus({
        record: ticket, events: view.events, receipts: view.receipts, conflicts: view.conflicts, mapped: hasServerMapping(ticket, view.mappings),
      });
      return { ticket, status: status === 'local' || status === 'syncing' ? 'pending' : status };
    }),
  };
}

export async function createDeviceTicketWithChat(runtime: Runtime, project: LocalProject, title: string, summarizeUnavailable: string) {
  if (!visibleInAccount(project.destination, accountDestination())) throw new Error('work_destination_changed');
  const { createLocalBrainPersistence } = await import('@seanhogg/builderforce-brain-embedded');
  const chatClientId = crypto.randomUUID();
  const chats = createLocalBrainPersistence({
    store: runtime.store, deviceId: runtime.deviceId, destination: project.destination, summarizeUnavailable, newId: () => chatClientId,
  });
  const chat = await chats.createChat({ title, mode: 'work' });
  try {
    return await runtime.work.createTicket({ title, projectId: project.id, chatClientId, destination: project.destination });
  } catch (error) {
    await chats.deleteChat?.(chat.id).catch(recordedFailure('Removing the orphaned device chat', undefined));
    throw error;
  }
}

/**
 * Explicitly adopt this device's unbound work, then run the existing guarded sync driver.
 *
 * A role that may not push binds its work all the same: unbound, it would be the next account's to adopt
 * on a shared browser. The driver sends nothing for that role, so this answers false while the work waits,
 * and `deviceWorkNeedsRole` is the reason.
 */
export async function syncDeviceWork(runtime: Runtime): Promise<boolean> {
  const destination = accountDestination();
  if (!destination || !canSyncDeviceWork() || !webPlatformPolicy().allows('synchronize')) return false;
  /**
   * Still this account and workspace: asked before every bind and every send. Another tab's switch
   * writes the token and the tenant one after the other, so a token that names another workspace
   * means they were read halfway through it.
   */
  const sameAccount = () => {
    const active = accountDestination();
    const tokenTenantId = tenantIdFromToken(getStoredTenantToken());
    return !!active && destinationKey(active) === destinationKey(destination)
      && (tokenTenantId === null || tokenTenantId === destination.tenantId);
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
  let previous = Infinity;
  while (sameAccount()) {
    const status = await driver.syncNow();
    if (status.state !== 'idle') return false;
    if (status.pending === 0) return true;
    const accepted = (status.lastSummary?.pushed ?? 0) + (status.lastSummary?.duplicates ?? 0);
    if (!accepted || status.pending >= previous) return false;
    previous = status.pending;
  }
  return false;
}
