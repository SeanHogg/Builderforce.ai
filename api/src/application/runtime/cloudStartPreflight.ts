/**
 * The cloud-start refusals of a dispatched run: the checks that must pass before a cloud run
 * actually starts (plan entitlement, container minutes, the ticket branch), and the terminal
 * path that fails the already-created row with the reason when one of them says no.
 */
import { reportCaughtError } from '../observability/caughtErrorReporter';
import { recordCloudToolEvent } from './cloudToolEvents';
import type { resolveCloudAgent } from './cloudAgent/agent';
import { notifyExecutionSubscribers } from './executionEvents';
import { preflightDispatchEntitlements } from './dispatchEntitlements';
import { shellRunStartRefusal } from './shellRunStartRefusal';
import { integrationCredentialSecret } from '../integrations/integrationCredentialSecret';
import { reserveTicketRepoBranch, resolveTicketRepoContext } from '../repos/commitFileAsPendingChange';
import type { CloudStartRefusal } from './dispatchAdmission';
import { ExecutionStatus } from '../../domain/shared/types';
import type { Env } from '../../env';
import type { Db } from '../../infrastructure/database/connection';
import type { RuntimeService } from './RuntimeService';
import type { ExecutionTaskRow, SubmittedExecution } from './submittedExecution';
import type { resolveCloudSurface } from './cloudDispatch';
import type { resolveDefaultRepoForTask } from '../repos/resolveDefaultRepo';

export interface CloudStartGuardInput {
  env: Env;
  db: Db;
  runtimeService: RuntimeService;
  tenantId: number;
  execution: SubmittedExecution;
  taskRow: ExecutionTaskRow;
  agent: Awaited<ReturnType<typeof resolveCloudAgent>>;
  surface: ReturnType<typeof resolveCloudSurface>;
  effectivePayload: string | undefined;
  repoRef: Awaited<ReturnType<typeof resolveDefaultRepoForTask>>;
}

/** The two halves of the cloud-start gate: the check, and the refusal that settles the row. */
export function cloudStartGuards(input: CloudStartGuardInput): {
  checkCloudStart: () => Promise<CloudStartRefusal | null>;
  refuseCloudStart: (refusal: CloudStartRefusal) => Promise<unknown>;
} {
  const { env, db, runtimeService, tenantId, execution, taskRow, agent, surface, effectivePayload, repoRef } = input;

  const refuseCloudStart = async ({ reason, message, planLimit }: CloudStartRefusal) => {
    await recordCloudToolEvent(db, {
      tenantId, cloudAgentRef: agent.ref, executionId: execution.id,
      toolName: 'runtime.route', category: 'planning', detail: { reason }, result: message,
    }).catch((error) => reportCaughtError(error, { source: 'application/runtime/cloudStartPreflight.ts', operation: 'refuseCloudStart' }));
    const result = await runtimeService.update(execution.id, { status: ExecutionStatus.FAILED, errorMessage: message });
    notifyExecutionSubscribers(execution.id, {
      type: 'done', executionId: execution.id, status: result.status, execution: result.toPlain(), ts: new Date().toISOString(),
    });
    return { ...result.toPlain(), refusal: { reason, message, ...(planLimit ? { planLimit } : {}) } };
  };

  const checkCloudStart = async (): Promise<CloudStartRefusal | null> => {
    const refusal = await preflightDispatchEntitlements(env, db, {
      tenantId, submittedBy: (execution.toPlain() as { submittedBy?: string | null } | null)?.submittedBy, payload: effectivePayload, cloudAgentRef: agent.ref ?? null,
    });
    if (refusal) return refusal;
    // A run that needs a shell with no container minutes (or credits) left is refused here, so the wall opens now.
    const noShell = await shellRunStartRefusal(env, db, {
      tenantId, executionId: execution.id, surface, title: taskRow.title, description: taskRow.description, payload: effectivePayload,
    });
    if (noShell) return noShell;
    if (repoRef) {
      const repo = await resolveTicketRepoContext(db, integrationCredentialSecret(env), tenantId, taskRow.id);
      if (repo.ok) {
        const reserved = await reserveTicketRepoBranch(db, tenantId, taskRow.id, repo.ctx);
        if (!reserved.ok) return { reason: 'ticket_branch_unavailable', message: reserved.reason };
      }
    }
    return null;
  };

  return { checkCloudStart, refuseCloudStart };
}
