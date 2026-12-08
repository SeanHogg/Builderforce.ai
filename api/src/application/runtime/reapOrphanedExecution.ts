/**
 * Use case: read-path orphan repair.
 *
 * Cloud runs execute in a `waitUntil` background task; if that isolate is
 * evicted (or an update throws) before writing a terminal status, the row is
 * left non-terminal and the UI polls "running" forever even though nothing is
 * executing — the "says completed but still running" symptom. There is no live
 * process to recover, so once a run exceeds a per-kind ceiling we mark it failed
 * on read.
 *
 * The cloud ceiling comes from {@link cloudSilenceCeilingMs} (keyed off the executor
 * stamped on the payload at dispatch). BOTH cloud executors — the durable
 * CloudRunnerDO and the Cloudflare Container — are long-lived: each heartbeats
 * `updatedAt` once per alarm tick, and a tick legitimately spans one slow LLM step
 * (60-90s+), so both get the generous long-lived ceiling, measured from last activity
 * below, and only a SILENT (crashed/hung) run is reaped. {@link orphanReason} then
 * reports it as a crash rather than a timeout. (There used to be a second, tight 90s
 * ceiling for an in-request Worker loop; that executor was unreachable and has been
 * removed.) A self-hosted host has a real long-lived process and keeps a far larger
 * ceiling still.
 *
 * Read-path repair (no cron needed): the stream's reconciliation poll calls
 * `getExecution` every few seconds, so an orphan self-heals on next view.
 * Bounded — only stale, non-terminal rows incur a write; healthy reads don't.
 */
import { reportCaughtError } from '../observability/caughtErrorReporter';
import { applyLandedLifecycle, landedRunOf } from './executionLandedEffects';
import { persistTransition } from './executionLanding';
import type { Execution } from '../../domain/execution/Execution';
import { AuditEvent } from '../../domain/audit/AuditEvent';
import { AuditEventType, ExecutionStatus, asExecutionId } from '../../domain/shared/types';
import {
  cloudOrphanReason, cloudSilenceCeilingMs, HOST_ORPHAN_REASON,
  PAUSED_DEADLINE_MS, PAUSED_ORPHAN_REASON,
} from './orphanReasons';
import { parseExecutor } from './cloudDispatch';
import type { RuntimeDeps } from './runtimeDeps';

const HOST_ORPHAN_MS = 30 * 60_000;

function isCloudRun(e: Execution): boolean {
  return e.agentHostId == null;
}

function isOrphaned(e: Execution, nowMs: number): boolean {
  // A run PAUSED on an `ask_human` question is live-but-idle: no executor is
  // burning time, so the silence ceilings below would be nonsense. It gets its own
  // GENEROUS deadline instead ({@link PAUSED_DEADLINE_MS}) — but it does get one.
  // Both `evaluateTaskAutoRun` and `laneRequirementGate` count 'paused' as a LIVE
  // run, and nothing used to reap one, so an unanswered question blocked every
  // future auto-run on that ticket forever.
  if (e.status === ExecutionStatus.PAUSED) {
    const idleSince = (e.updatedAt ?? e.startedAt ?? e.createdAt).getTime();
    return nowMs - idleSince > PAUSED_DEADLINE_MS;
  }
  const live = e.status === ExecutionStatus.PENDING
    || e.status === ExecutionStatus.SUBMITTED
    || e.status === ExecutionStatus.RUNNING;
  if (!live) return false;
  // Cloud runs are measured from last activity (`updatedAt`), not start: a
  // CloudRunnerDO bumps updatedAt every alarm tick, so a healthy multi-minute
  // run looks alive (heartbeat) and only a run that has gone silent for the
  // ceiling is reaped. The dying interim Worker loop never bumps updatedAt mid-
  // run, so it still fast-fails ~90s after it started. A self-hosted host
  // measures from start with a far larger ceiling.
  const sinceMs = isCloudRun(e)
    ? (e.updatedAt ?? e.createdAt).getTime()
    : (e.startedAt ?? e.updatedAt ?? e.createdAt).getTime();
  // Cloud ceiling is per-surface: a long-lived executor (durable DO / container)
  // heartbeats once per alarm tick and a tick spans one (possibly slow) LLM step, so
  // it must not be reaped at the serverless 90s wall — only the in-request 'worker'
  // loop keeps that tight fast-fail (execution #136: a 93s durable tick reaped at 90s
  // while still alive). The executor is stamped on the payload at dispatch.
  const ceiling = isCloudRun(e)
    ? cloudSilenceCeilingMs(parseExecutor(e.payload))
    : HOST_ORPHAN_MS;
  return nowMs - sinceMs > ceiling;
}

/** Actionable reason for a reaped run. Cloud runs split by how long they made
 *  progress: a short-lived one hit the serverless ~30s wall, while one that
 *  heartbeated past the wall ran on a long-lived executor (durable/container) and
 *  crashed — so it must NOT be told to "downgrade to a durable runtime". Host runs
 *  lost their process/connection. */
function orphanReason(e: Execution): string {
  if (e.status === ExecutionStatus.PAUSED) return PAUSED_ORPHAN_REASON;
  if (!isCloudRun(e)) return HOST_ORPHAN_REASON;
  const startedMs = (e.startedAt ?? e.createdAt)?.getTime();
  const lastActivityMs = (e.updatedAt ?? e.createdAt)?.getTime();
  return cloudOrphanReason(startedMs, lastActivityMs);
}

export async function reapIfOrphaned(deps: RuntimeDeps, e: Execution): Promise<Execution> {
  if (!isOrphaned(e, Date.now())) return e;
  // Cloud runs: attempt the once-only durable self-heal BEFORE failing, so a
  // crashed/evicted run recovers regardless of who detects it first. Idempotent —
  // a run that already used its retry just falls through to the normal fail.
  if (isCloudRun(e) && deps.ports.onCloudOrphan) {
    try {
      if ((await deps.ports.onCloudOrphan(e)) === 'requeued') {
        return (await deps.executions.findById(asExecutionId(e.id))) ?? e;
      }
    } catch (error) {
      reportCaughtError(error, { source: "application/runtime/reapOrphanedExecution.ts", operation: "reapIfOrphaned", context: { logMessage: '[runtime-orphan] cloud self-heal threw; marking run failed', details: {
        executionId: Number(e.id),
        tenantId: Number(e.tenantId),
        error: error instanceof Error ? `${error.name}: ${error.message}` : String(error),
      } } });
    }
  }
  try {
    const failed = e.markFailed(orphanReason(e));
    const { won, execution: saved } = await persistTransition(deps.executions, failed);
    if (!won) return saved; // lost the race to another terminal transition: the winner owns the side effects
    await deps.audit.save(AuditEvent.create({
      tenantId:     e.tenantId,
      userId:       null,
      eventType:    AuditEventType.EXECUTION_FAILED,
      resourceType: 'execution',
      resourceId:   String(e.id),
      metadata:     JSON.stringify({ reason: 'orphaned_timeout', priorStatus: e.status }),
    }));
    // Surface the orphan failure on the Logs/Timeline (telemetry-only views).
    await deps.ports.onTerminalFailure?.(saved);
    // …and the SAME lifecycle fan-out update() owes a FAILED run (task sync, managed callback,
    // attribution, and the chat milestone: a human driving the conversation must hear the run died,
    // not just watch the board stop moving). Idempotent (run:{id}:failed), so racing the cron
    // reaper's own fan-out is harmless.
    await applyLandedLifecycle(
      { tasks: deps.tasks, audit: deps.audit, ports: deps.ports },
      landedRunOf(saved),
      { status: ExecutionStatus.FAILED, errorMessage: orphanReason(e) },
    );
    return saved;
  } catch (error) {
    reportCaughtError(error, { source: "application/runtime/reapOrphanedExecution.ts", operation: "reapIfOrphaned", context: { logMessage: '[runtime-orphan] failed to persist orphan transition', details: {
      executionId: Number(e.id),
      tenantId: Number(e.tenantId),
      priorStatus: e.status,
      error: error instanceof Error ? `${error.name}: ${error.message}` : String(error),
    } } });
    return e; // best-effort — never block a read on the repair
  }
}
