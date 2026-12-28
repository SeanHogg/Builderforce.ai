/**
 * The wire shape of a typed run blocker (AE-08), shared by both execution-state doors
 * (`PATCH /api/runtime/executions/:id/state` and `PATCH /api/agent-hosts/:id/executions/:eid/state`).
 *
 * The kind set and the field limits are the domain's (`@builderforce/agent-tools/run-guards`), never restated here:
 * an unknown kind or an over-long field is a 400 naming the field, and an admitted body is turned into
 * a redacted `RunBlocker` by the one constructor before any handler sees it.
 */
import { createRunBlocker, RUN_BLOCKER_DETAIL_MAX, RUN_BLOCKER_KINDS, RUN_BLOCKER_REASON_MAX } from '@builderforce/agent-tools/run-guards';
import { z } from './requestBody';

const zBlockerText = (max: number) => z.string().trim().min(1).max(max);

export const zRunBlocker = z.object({
  kind: z.enum(RUN_BLOCKER_KINDS),
  reason: zBlockerText(RUN_BLOCKER_REASON_MAX),
  evidence: zBlockerText(RUN_BLOCKER_DETAIL_MAX),
  nextAction: zBlockerText(RUN_BLOCKER_DETAIL_MAX),
}).transform(createRunBlocker);

/** A blocker IS the incomplete outcome: a state report may carry one only with status `failed`. */
export function blockerOnlyWhenFailed<T extends z.ZodType<{ status: string; blocker?: unknown }>>(schema: T) {
  return schema.refine((body) => body.blocker == null || body.status === 'failed', {
    path: ['blocker'],
    message: "a blocker can only be reported with status 'failed'",
  });
}
