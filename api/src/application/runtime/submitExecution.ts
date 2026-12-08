/**
 * Use case: submit a task for execution — creates the execution row, stamps the tenant's governance
 * gates onto its payload, audits the submission and announces the new run to the board.
 */
import { reportCaughtError } from '../observability/caughtErrorReporter';
import { Execution } from '../../domain/execution/Execution';
import { AuditEvent } from '../../domain/audit/AuditEvent';
import {
  AuditEventType, asTaskId, asAgentId, asAgentHostId, asTenantId,
} from '../../domain/shared/types';
import { NotFoundError, ForbiddenError, ServiceUnavailableError } from '../../domain/shared/errors';
import { parseCloudAgentRef, stripAdmissionStamps } from './cloudDispatch';
import { coercePolicyGates } from '@builderforce/agent-tools';
import { notifyExecutionSubscribers } from './executionEvents';
import type { RuntimeDeps } from './runtimeDeps';

export interface SubmitTaskDto {
  taskId:      number;
  agentId?:    number;
  agentRegistrationId?: string;
  agentHostId?:     number | null;
  tenantId:    number;
  submittedBy: string;
  sessionId?:  string | null;
  payload?:    string;
  /** Trusted execution surface, assigned by server routing/auth context. */
  source?:     'agent' | 'vscode' | 'brain';
}

/**
 * Stamp the effective governance gates onto a dispatch payload. Returns the
 * payload unchanged when nothing resolves or when the resolver is unwired. A
 * wired resolver that fails is fail-closed: an agent run must not start without
 * knowing which governance policy applies.
 * the caller ALREADY carried gates (a `deploy()`-and-dispatch run compiles its
 * own onto the spec): those are merged AFTER the tenant's and can only add to them.
 */
async function withPolicyGates(
  deps: RuntimeDeps,
  payload: string | undefined,
  tenantId: number,
  projectId: number | null,
): Promise<string | undefined> {
  if (!deps.ports.resolvePolicyGates) return payload;
  try {
    let obj: Record<string, unknown> = {};
    if (payload) {
      try { obj = JSON.parse(payload) as Record<string, unknown>; } catch { obj = {}; }
    }
    // The tenant's gates are ALWAYS resolved. Gates already on the payload (a sub-agent child inheriting its parent's, a
    // `deploy()` run compiling its own onto the spec) can only ADD restrictions: they are merged after the tenant's and
    // never replace or drop one (an id the tenant already holds keeps the tenant's gate).
    const gates = await deps.ports.resolvePolicyGates({
      tenantId, projectId, agentRef: parseCloudAgentRef(payload) ?? null,
    });
    const supplied = Array.isArray(obj.policyGates) ? coercePolicyGates(obj.policyGates) : [];
    const tenantIds = new Set(gates.map((g) => g.id));
    const merged = [...gates, ...supplied.filter((g) => !tenantIds.has(g.id))];
    if (merged.length === 0) return payload;
    // ALWAYS the compact form: it is what the cloud engines enforce (a class gate also catches MCP, builtin and connector
    // tools). A host that predates class gates is handed them spelled out per tool where the frame is sent to it (the host relay).
    obj.policyGates = merged;
    return JSON.stringify(obj);
  } catch (error) {
    reportCaughtError(error, { source: "application/runtime/submitExecution.ts", operation: "withPolicyGates", context: { logMessage: '[runtime-policy] policy gate resolution failed; dispatch blocked', details: {
      tenantId,
      projectId,
      error: error instanceof Error ? `${error.name}: ${error.message}` : String(error),
    } } });
    throw new ServiceUnavailableError(
      'Agent execution is temporarily paused because governance policy could not be resolved. Try again shortly.',
    );
  }
}

export async function submitExecution(deps: RuntimeDeps, dto: SubmitTaskDto): Promise<Execution> {
  const source = dto.source ?? 'agent';
  if (source === 'agent' && deps.ports.isAgentExecutionEnabled && !(await deps.ports.isAgentExecutionEnabled(dto.tenantId))) {
    throw new ForbiddenError(
      'Agent execution is disabled for this workspace. A manager must re-enable it in Settings.',
    );
  }

  const task = await deps.tasks.findById(asTaskId(dto.taskId));
  if (!task) throw new NotFoundError('Task', dto.taskId);

  if (dto.agentId !== undefined) {
    const agent = await deps.ports.resolveLegacyAgent?.(dto.agentId, dto.tenantId);
    if (!agent) throw new NotFoundError('Agent', dto.agentId);
    if (!agent.active) throw new ForbiddenError('Agent is not active');
  }
  if (dto.agentRegistrationId !== undefined) {
    const registration = await deps.ports.resolveAgentRegistration?.(dto.agentRegistrationId, dto.tenantId);
    if (!registration) throw new NotFoundError('Agent registration', dto.agentRegistrationId);
    if (!registration.active) throw new ForbiddenError('Agent registration is not active');
  }

  // Governance: stamp the tenant's effective policy gates onto the payload so the
  // engine's `evaluatePolicyGate` seam enforces them. Done here — the single
  // execution funnel — so EVERY dispatch path is gated, not just the ones that
  // remembered to ask.
  const projectId = (task.toPlain() as { projectId?: number }).projectId ?? null;
  const payload = await withPolicyGates(deps, stripAdmissionStamps(dto.payload), dto.tenantId, projectId);

  const execution = await deps.executions.save(
    Execution.create({
      taskId:      asTaskId(dto.taskId),
      agentId:     dto.agentId != null ? asAgentId(dto.agentId) : null,
      agentRegistrationId: dto.agentRegistrationId ?? null,
      agentHostId:      dto.agentHostId != null ? asAgentHostId(dto.agentHostId) : null,
      tenantId:    asTenantId(dto.tenantId),
      submittedBy: dto.submittedBy,
      sessionId:   dto.sessionId ?? null,
      payload:     payload ?? null,
      source,
    }),
  );

  await deps.audit.save(AuditEvent.create({
    tenantId:     asTenantId(dto.tenantId),
    userId:       dto.submittedBy,
    eventType:    AuditEventType.TASK_SUBMITTED,
    resourceType: 'execution',
    resourceId:   String(execution.id),
    metadata:     JSON.stringify({
      taskId: dto.taskId,
      agentId: dto.agentId,
      agentRegistrationId: dto.agentRegistrationId ?? null,
      agentHostId: dto.agentHostId ?? null,
      sessionId: dto.sessionId ?? null,
      source,
    }),
  }));

  // ── THE RUN EXISTS NOW — SAY SO ON THE BOARD ────────────────────────────────
  // Every LATER lifecycle event fans out to the project room (pending→running→done),
  // but CREATION did not: an autonomously dispatched run appeared on the board only
  // when `useBoardLiveRuns` next polled, so a ticket a human had just dragged sat
  // visibly idle for up to a poll interval while the agent was already working.
  // Same notifier, same event shape — the sink ignores anything that is not a
  // lifecycle event, and a `status_change` at creation IS one.
  notifyExecutionSubscribers(execution.id, {
    type: 'status_change',
    executionId: execution.id,
    status: execution.toPlain().status,
    execution: execution.toPlain(),
    ts: new Date().toISOString(),
  });

  return execution;
}
