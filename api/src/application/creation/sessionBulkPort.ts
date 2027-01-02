/**
 * Many creation sessions deleted, archived, brought back or merged by one request of the library (`POST /api/collections/creation-session/bulk`).
 *
 * Every session goes through the same use case as one alone (`sessionWork.ts`), so who may do it, what refuses it, and who hears of it
 * are the same. That is why no workspace permission is asked here: the person's role in each session decides.
 */
import { SESSION_BULK_MAX, SESSION_MERGE_MAX } from '@builderforce/creation-canvas-contract';
import type { BulkSkipReason, BulkSkipped } from '@builderforce/interaction-contract';
import { isUuid } from '../../domain/shared/uuid';
import { PlanLimitError } from '../../domain/tenant/planLimitError';
import type { Env } from '../../env';
import type { Db } from '../../infrastructure/database/connection';
import type { BulkEntityPort, BulkOutcome, BulkPortContext } from '../collections/bulkEntityPorts';
import { reportCaughtError } from '../observability/caughtErrorReporter';
import { mapWithConcurrency } from '../runtime/boundedPool';
import type { SessionWork } from './sessionWork';
import type { ArchiveResult, Asker, MergeResult, RemovalResult } from './sessionWorkPorts';

export type SessionBulkWork = Pick<SessionWork, 'mergeSeveral' | 'changeSeveral' | 'leftOut'>;

/** Sessions worked on at a time: each has a transaction of its own. */
const AT_ONCE = 4;

/** Why this session was left as it is; null when it was done. */
const reasonOf = ({ kind }: MergeResult | RemovalResult | ArchiveResult): BulkSkipReason | null =>
  (kind === 'missing' ? 'not_found' : kind === 'already' ? 'already' : kind === 'quota' ? 'limit' : kind === 'refused' || kind === 'invalid' ? 'conflict' : null);

/** Each of them, whatever becomes of the others: what was done before one fails must be told, or it could not be taken back. */
async function each(
  { tenantId, dryRun }: BulkPortContext, ids: readonly string[], atOnce: number, act: (id: string) => Promise<BulkSkipReason | null>,
): Promise<BulkOutcome> {
  if (dryRun) return { succeeded: [], skipped: [] };
  const reasons = await mapWithConcurrency(ids, atOnce, async (id) => {
    if (!isUuid(id)) return 'not_found';
    try {
      return await act(id);
    } catch (error) {
      // The workspace's storage is full: an answer, not a fault.
      if (error instanceof PlanLimitError) return 'limit';
      reportCaughtError(error, { source: 'application/creation/sessionBulkPort.ts', operation: 'each', context: { tenantId, sessionId: id } });
      return 'conflict';
    }
  });
  return {
    succeeded: ids.filter((_, at) => reasons[at] === null),
    skipped: ids.flatMap((id, at): BulkSkipped[] => { const reason = reasons[at]; return reason ? [{ id, reason }] : []; }),
  };
}

export function createSessionBulkPort(workFor: (db: Db) => (env: Env) => SessionBulkWork): BulkEntityPort {
  const askedOf = (ctx: BulkPortContext): { work: SessionBulkWork; asker: Asker } =>
    ({ work: workFor(ctx.db)(ctx.env), asker: { tenantId: ctx.tenantId, userId: ctx.actor } });
  return {
    entity: 'creation-session',
    capabilities: ['delete', 'archive', 'restore', 'merge'],
    permissions: {},
    bulkMax: SESSION_BULK_MAX,
    mergeMax: SESSION_MERGE_MAX,

    delete: (ctx, ids) => {
      const { work, asker } = askedOf(ctx);
      return work.changeSeveral(asker, (change) => each(ctx, ids, AT_ONCE, async (id) => reasonOf(await change.remove(id))));
    },

    archive: (ctx, ids, archived) => {
      const { work, asker } = askedOf(ctx);
      // One that comes back takes room in the plan, which the next one counts: they come back one after the other.
      return work.changeSeveral(asker, (change) => each(ctx, ids, archived ? AT_ONCE : 1, async (id) => {
        const result = await change.setArchived(id, archived);
        // A deleted one is in no archive: it comes back as it was.
        return reasonOf(result.kind === 'missing' && !archived ? await change.restore(id) : result);
      }));
    },

    merge: async (ctx, targetId, sourceIds, dryRun) => {
      const { work, asker } = askedOf(ctx);
      const sources = sourceIds.filter(isUuid);
      if (dryRun) return { succeeded: [], skipped: [], leftOut: isUuid(targetId) ? await work.leftOut(asker, targetId, sources) : [] };
      if (!isUuid(targetId)) return { ...await each(ctx, sourceIds, 1, async () => 'not_found'), mergeIds: [] };
      const mergeIds: string[] = [];
      // One after the other: each changes the board of the one that stays.
      const outcome = await work.mergeSeveral(asker, targetId, (merge) => each(ctx, sourceIds, 1, async (id) => {
        const result = await merge({ sourceSessionId: id });
        if (result.kind === 'merged') mergeIds.push(result.mergeId);
        return reasonOf(result);
      }));
      return { ...outcome, mergeIds };
    },

    // `SessionWork` has told everybody already.
    invalidate: async () => undefined,
  };
}
