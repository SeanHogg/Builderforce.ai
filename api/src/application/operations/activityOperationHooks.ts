/**
 * Wires the activity log's listener port to the operations engine, for the API Worker only
 * (see `activity/activityHooks.ts` for why the log itself cannot import operations).
 *
 * - an audit write is when audit events reach a collector: the event half of
 *   `otel-audit-export` (batched by its `minIntervalMs`);
 * - a timeline read also projects lifecycle rows a direct SQL writer left in the outbox: the
 *   lazy half of `execution-lifecycle-outbox` (throttled by the operation).
 */
import { onActivityRead, onActivityRecorded } from '../activity/activityHooks';
import { triggerOperation } from './triggerOperation';

/** Register once at the composition root; returns an unregister function. */
export function registerActivityOperationHooks(): () => void {
  const offRecorded = onActivityRecorded((env) => triggerOperation(env, undefined, 'otel-audit-export'));
  const offRead = onActivityRead((env) => triggerOperation(env, undefined, 'execution-lifecycle-outbox', 'lazy'));
  return () => {
    offRecorded();
    offRead();
  };
}
