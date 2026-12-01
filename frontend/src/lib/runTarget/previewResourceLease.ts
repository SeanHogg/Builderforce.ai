import type { ResourceBudget } from '@builderforce/app-detect/manifest';
import { readSession, writeSession, removeSession } from '@/lib/storage';
import { apiRequest } from '@/lib/apiClient';
import { recordedFailure } from '@/lib/reportError';

type Receipt = { leaseId: string; ownerId: string };
export interface PreviewReservation {
  active(): boolean;
  bind(onExpiry: () => void): void;
  release(): Promise<void>;
}

/** A receipt lives outside the guest VFS. A reloaded tab must fence its previous owner. */
export async function reservePreviewBudget(projectId: string, budget: ResourceBudget): Promise<PreviewReservation> {
  const project = Number(projectId);
  if (!Number.isSafeInteger(project) || project <= 0) throw new Error('resourceBudget.projectId');
  const storageKey = 'builderforce.preview.resourceLease.' + projectId;
  const previousText = readSession(storageKey);
  const previous: Receipt | null = previousText ? JSON.parse(previousText) : null;
  const ownerId = crypto.randomUUID();
  let leaseId = previous?.leaseId ?? crypto.randomUUID();
  const post = <T>(action: string, fields: object) => apiRequest<T>('/api/runtime/resource-leases/' + action, {
    method: 'POST', body: JSON.stringify({ projectId: project, leaseId, ownerId, ...fields }),
    expectedErrors: [400, 403, 404, 409, 429, 503],
  });
  const reserve = (priorOwner?: string) => post<{ validUntil: string }>('reserve', { resourceBudget: budget, priorOwner });
  // Keep the previous receipt until the server acknowledges the transfer. If its budget or
  // lifetime changed, fresh admission must still fit alongside any outstanding reservation.
  let grant: { validUntil: string };
  try {
    grant = await reserve(previous?.ownerId);
  } catch (error) {
    if (!previous || !(error instanceof Error) || !error.message.includes('resourceBudget.unavailable')) throw error;
    leaseId = crypto.randomUUID();
    grant = await reserve();
  }
  const receipt = JSON.stringify({ leaseId, ownerId });
  let done = false;
  let expired = false;
  let deadline = 0;
  let stop: (() => void) | undefined;
  let renewal: ReturnType<typeof setTimeout>;
  let expiry: ReturnType<typeof setTimeout>;
  function expire() {
    if (done || expired) return;
    expired = true;
    clearTimeout(renewal);
    stop?.();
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
      } catch {
        // The existing deadline still governs if the server cannot renew.
      }
    }, 30_000);
  }
  try {
    if (!writeSession(storageKey, receipt)) throw new Error('resourceBudget.receiptUnavailable');
    schedule(grant.validUntil);
  } catch (error) {
    await post('release', {});
    throw error;
  }
  return {
    active() { return !done && !expired && deadline > Date.now(); },
    bind(onExpiry) { stop = onExpiry; if (expired) stop(); },
    async release() {
      if (done) return;
      done = true;
      clearTimeout(renewal);
      clearTimeout(expiry);
      try {
        if (readSession(storageKey) === receipt) removeSession(storageKey);
      } finally {
        await post('release', {}).catch(recordedFailure('Releasing preview resources', undefined));
      }
    },
  };
}
