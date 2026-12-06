/**
 * Trigger sync — keeps the `workflow_triggers` registry in agreement with a
 * definition's graph. Called on every create / update / import of a definition:
 * it deletes the definition's existing trigger rows and recreates them from the
 * current activatable trigger nodes, carrying the definition's run target and
 * computing each row's activation state:
 *
 *   schedule       → next_run_at from the cron expression (in its timezone)
 *   rss            → next_run_at = now (poll on the next tick) + empty cursor
 *   webhook        → random token + optional signing secret
 *   inbound-email  → random token (the inbox local-part) + optional secret
 *
 * Existing webhook/inbound-email tokens are preserved across re-sync (matched by
 * nodeId) so a published webhook URL / email address survives an edit.
 */

import { eq } from 'drizzle-orm';
import { workflowTriggers } from '../../infrastructure/database/schema';
import { scopedToTenant } from '../../infrastructure/database/tenantScope';
import {
  extractTriggers,
  triggerNeedsToken,
  generateTriggerToken,
  configString,
  type TriggerSpec,
} from '../../domain/workflowTriggers';
import { isValidCron } from '../../domain/workflowSchedule';
import { safeNextCronTime } from './safeNextCronTime';
import { bumpEventTriggerListeners } from './eventTriggerListeners';
import { signalPendingWork } from '../operations/workIndicators';
import type { WorkflowDefinition } from '../../domain/workflowGraph';
import type { RunTarget } from './instantiateRun';
import type { Env } from '../../env';
import type { Db } from '../../infrastructure/database/connection';

export interface SyncTriggersParams {
  definitionId: string;
  tenantId: number;
  segmentId?: string | null;
  definition: WorkflowDefinition;
  target: RunTarget;
  /**
   * Worker env, when the caller has one. Re-arms the cached "is anyone listening
   * for this event type?" gate that `fireEventTriggers` consults, so a trigger the
   * user just published fires on the very next event instead of after a TTL.
   * Invalidating HERE rather than at each call site is deliberate — this function
   * is the single writer of the registry, so no caller can forget.
   */
  env?: Env;
}

/** Compute the initial activation state for one trigger row. */
function activationFor(
  spec: TriggerSpec,
  now: Date,
  existingToken: string | undefined,
): { token: string | null; secret: string | null; nextRunAt: Date | null; cursor: string | null } {
  if (spec.triggerType === 'schedule') {
    const cron = configString(spec.config, 'cron');
    const tz = configString(spec.config, 'timezone') ?? 'UTC';
    const armed = cron && isValidCron(cron) ? safeNextCronTime(cron, now, tz, 'application/workflow/triggerSync.ts') : null;
    const nextRunAt = armed && 'next' in armed ? armed.next : null;
    return { token: null, secret: null, nextRunAt, cursor: null };
  }
  if (spec.triggerType === 'rss') {
    // Poll on the next tick; cursor stays empty until the first item is seen.
    return { token: null, secret: null, nextRunAt: now, cursor: null };
  }
  // webhook / inbound-email — keep an existing token so published URLs survive edits.
  if (triggerNeedsToken(spec.triggerType)) {
    return {
      token: existingToken ?? generateTriggerToken(),
      secret: configString(spec.config, 'secret') ?? null,
      nextRunAt: null,
      cursor: null,
    };
  }
  return { token: null, secret: null, nextRunAt: null, cursor: null };
}

/**
 * Re-sync the trigger registry for one definition. Idempotent: safe to call on
 * every save. Returns the number of activatable triggers now registered.
 */
export async function syncDefinitionTriggers(db: Db, params: SyncTriggersParams): Promise<number> {
  const specs = extractTriggers(params.definition);

  // Preserve existing webhook/inbound-email tokens by nodeId so a published
  // address survives a graph edit.
  const existing = await db
    .select({ nodeId: workflowTriggers.nodeId, token: workflowTriggers.token })
    .from(workflowTriggers)
    .where(eq(workflowTriggers.definitionId, params.definitionId));
  const tokenByNode = new Map(existing.map((r) => [r.nodeId, r.token ?? undefined]));

  // Replace the whole set — simplest correct re-sync; the per-definition row
  // count is tiny (one per trigger node).
  await db.delete(workflowTriggers).where(eq(workflowTriggers.definitionId, params.definitionId));

  if (specs.length === 0) {
    await bumpEventTriggerListeners(params.env, params.tenantId);
    return 0;
  }

  const now = new Date();
  const rows = specs.map((spec) => {
    const act = activationFor(spec, now, tokenByNode.get(spec.nodeId));
    return {
      tenantId: params.tenantId,
      segmentId: params.segmentId ?? null,
      definitionId: params.definitionId,
      nodeId: spec.nodeId,
      triggerType: spec.triggerType,
      enabled: true,
      config: JSON.stringify(spec.config),
      runtime: params.target.runtime,
      agentHostId: params.target.runtime === 'host' ? params.target.agentHostId ?? null : null,
      cloudAgentRef: params.target.runtime === 'cloud' ? params.target.cloudAgentRef ?? null : null,
      token: act.token,
      secret: act.secret,
      nextRunAt: act.nextRunAt,
      cursor: act.cursor,
      createdAt: now,
      updatedAt: now,
    };
  });
  await db.insert(workflowTriggers).values(rows);

  // An RSS trigger is armed `nextRunAt = now` and a schedule at its next cron instant, but the cron
  // gate's next-due stamp is only as fresh as the last ACTIVE tick — it cannot know about a row
  // armed since. One signal buys a tick, and that tick re-publishes the stamp with this row in it,
  // so a schedule armed on an idle platform fires on time instead of at the next floor sweep.
  if (params.env && rows.some((row) => row.nextRunAt != null)) await signalPendingWork(params.env);

  await bumpEventTriggerListeners(params.env, params.tenantId);
  return specs.length;
}
