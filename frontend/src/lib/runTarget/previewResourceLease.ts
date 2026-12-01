import type { ResourceBudget } from '@builderforce/app-detect/manifest';
import { readSession, readSessionJson, writeSession, removeSession } from '@/lib/storage';
import { apiRequest } from '@/lib/apiClient';
import { recordedFailure } from '@/lib/reportError';

type Receipt = { leaseId: string; ownerId: string };
type PendingReceipt = Receipt & { priorOwner?: string; budgetKey: string };

export interface PreviewReservation {
  active(): boolean;
  bind(onExpiry: () => void): void;
  release(): Promise<void>;
}

interface LiveGrant {
  budget: ResourceBudget;
  active(): boolean;
  acquire(): PreviewReservation;
}

const liveGrants = new Map<number, LiveGrant>();

/** A stored receipt, or `null` when absent or corrupt: a bad tab-storage value must not block every Run. */
function readReceipt<T extends Receipt>(key: string): T | null {
  const value = readSessionJson<Partial<T>>(key);
  return value && typeof value === 'object' && typeof value.leaseId === 'string' && typeof value.ownerId === 'string'
    ? value as T
    : null;
}

/** A receipt lives outside the guest VFS. A reloaded tab must fence its previous owner. */
export async function reservePreviewBudget(projectId: string, budget: ResourceBudget): Promise<PreviewReservation> {
  const project = Number(projectId);
  if (!Number.isSafeInteger(project) || project <= 0) throw new Error('resourceBudget.projectId');
  const storageKey = 'builderforce.preview.resourceLease.' + projectId;
  const live = liveGrants.get(project);
  if (live?.active() && Object.entries(live.budget).every(([key, amount]) => budget[key as keyof ResourceBudget] === amount)) {
    // A replacement and the existing run may briefly share the same grant.
    // Cancelling either holder must leave the other one accounted for.
    return live.acquire();
  }
  const previous = live?.active() ? null : readReceipt<Receipt>(storageKey);
  const pendingKey = storageKey + '.pending';
  const pending = readReceipt<PendingReceipt>(pendingKey);
  const budgetKey = [budget.cpuMillis, budget.memoryMiB, budget.wallSeconds, budget.storageMiB].join('/');
  const retry = pending?.budgetKey === budgetKey ? pending : null;
  const ownerId = retry?.ownerId ?? crypto.randomUUID();
  let leaseId = retry?.leaseId ?? previous?.leaseId ?? crypto.randomUUID();
  const post = <T>(action: string, fields: object) => apiRequest<T>('/api/runtime/resource-leases/' + action, {
    method: 'POST', body: JSON.stringify({ projectId: project, leaseId, ownerId, ...fields }),
    expectedErrors: [400, 403, 404, 409, 429, 503],
  });
  const reserve = (priorOwner?: string) => post<{ validUntil: string }>('reserve', { resourceBudget: budget, priorOwner });
  // Keep the previous receipt until the server acknowledges the transfer. If its budget or
  // lifetime changed, fresh admission must still fit alongside any outstanding reservation.
  async function requestGrant(priorOwner?: string) {
    // The request identity must survive a dropped response or a renderer crash
    // between the database COMMIT and the receipt being acknowledged by this tab.
    const attempt = JSON.stringify({ ownerId, leaseId, priorOwner, budgetKey } satisfies PendingReceipt);
    if (!writeSession(pendingKey, attempt)) throw new Error('resourceBudget.receiptUnavailable');
    try {
      return await reserve(priorOwner);
    } catch (error) {
      const status = (error as { status?: number } | null)?.status ?? 0;
      if ((status >= 400 && status < 500) || (error instanceof Error && error.message.includes('resourceBudget.'))) {
        if (readSession(pendingKey) === attempt) removeSession(pendingKey);
      }
      throw error;
    }
  }
  let grant: { validUntil: string };
  try {
    grant = await requestGrant(retry ? retry.priorOwner : previous?.ownerId);
  } catch (error) {
    if ((!previous && !retry) || !(error instanceof Error) || !error.message.includes('resourceBudget.unavailable')) throw error;
    leaseId = crypto.randomUUID();
    grant = await requestGrant();
  }
  const receipt = JSON.stringify({ leaseId, ownerId });
  let done = false;
  let expired = false;
  let deadline = 0;
  const stops = new Map<object, (() => void) | undefined>();
  let renewal: ReturnType<typeof setTimeout>;
  let expiry: ReturnType<typeof setTimeout>;
  function expire() {
    if (done || expired) return;
    expired = true;
    clearTimeout(renewal);
    for (const stop of stops.values()) stop?.();
  }
  function schedule(validUntil: string) {
    deadline = Date.parse(validUntil);
    const remaining = deadline - Date.now();
    if (!(remaining > 0)) { expire(); return; }
    expiry = setTimeout(expire, remaining);
    if (remaining > 35_000) renewal = setTimeout(async () => {
      try {
        const next = await reserve();
        if (done || expired) return;
        clearTimeout(expiry);
        schedule(next.validUntil);
      } catch (error) {
        // The existing deadline still governs if the server cannot renew.
        recordedFailure('Renewing preview resources', undefined)(error);
      }
    }, 30_000);
  }
  try {
    if (!writeSession(storageKey, receipt)) throw new Error('resourceBudget.receiptUnavailable');
    removeSession(pendingKey);
    schedule(grant.validUntil);
  } catch (error) {
    await post('release', {});
    throw error;
  }
  const shared: LiveGrant = {
    budget,
    active: () => !done && !expired && deadline > Date.now(),
    acquire() {
      const holder = {};
      stops.set(holder, undefined);
      return {
        active: () => stops.has(holder) && shared.active(),
        bind(onExpiry) {
          if (!stops.has(holder)) return;
          stops.set(holder, onExpiry);
          if (expired) onExpiry();
        },
        async release() {
          if (!stops.delete(holder) || stops.size > 0) return;
          done = true;
          clearTimeout(renewal);
          clearTimeout(expiry);
          if (liveGrants.get(project) === shared) liveGrants.delete(project);
          if (readSession(storageKey) === receipt) removeSession(storageKey);
          await post('release', {}).catch(recordedFailure('Releasing preview resources', undefined));
        },
      };
    },
  };
  liveGrants.set(project, shared);
  return shared.acquire();
}
