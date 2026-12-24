/**
 * cloudRunTail — what the cloud does AFTER the one agent returns (PRD 35 WS3): map the agent's
 * outcome onto the result every cloud surface already settles, and, when the run is truly over,
 * hand its leases back, verify and remember what it learned, and land the pull request.
 *
 * This is HOST work above the agent (the board and governance layer, §6.9): the agent decides
 * whether a run finished; the cloud decides what finishing a ticket MEANS (the PR, the merge,
 * the summary comment). Nothing here judges the run's work.
 *
 * The mapping keeps the old engine's paths exactly:
 *   • finished, cancelled, a stall that gave up and a tripped breaker all LAND the run (leases,
 *     verify note, memory, `finalizeCloudRun` — teardown, verdict, summary, principal revoke);
 *   • containment and a gateway failure the model policy did not route around are hard stops
 *     with no finalize and no lease release, as before;
 *   • an exception that is not a model-transport failure is RE-THROWN, so the Durable Object's
 *     eviction handling re-arms the run instead of failing it.
 */
import {
  measureWorkflow, type EventSink, type WorkflowScope, ModelTransportError, isRunCancelled, applyWorkEvidence, evaluateRunWork, missingReviewVerdictMessage, runEndTail, tallyVerify, verifyRunWork,
  type InRunVerifyOutcome, type RunOutcome, type RunState, type RunTally, type VerifySandbox,
} from '@builderforce/agent-run';
import { learnLandedCloudRun, outcomeLearningSeamDeps } from '../runOutcomes/outcomeLearningSeams';
import type { RunSandbox } from './sandbox/runSandbox';
import { buildRuntimeService } from '../../buildRuntimeService';
import { releaseAllForExecution } from '../coordination/leaseService';
import { coordinationScopeKey } from '../../domain/coordination/resourceKey';
import { reportCaughtError, reportedFallback } from '../observability/caughtErrorReporter';
import { commitRunMemory, recordRunVerifyEvents } from './cloudAgent/runEndMemory';
import { snapshotWrittenHashes } from './cloudAgent/writtenFileHashes';
import { lastPersonSteerSender } from './executionSteering';
import { finalizeCloudRun } from './cloudFinalize';
import { recordCloudToolEvent } from './cloudToolEvents';
import { CHILD_WORK_RECORDED, cloudAssignedWork } from './cloudWork';
import { revokeRunPrincipal } from '../agentIdentity/agentRunIdentity';
import { redactThenCap } from '../../infrastructure/security/redactSecrets';
import { createRunBlocker, RUN_BLOCKER_REASON_MAX } from '@builderforce/run-guards';
import type { CloudModelPort } from './cloudAdapterModel';
import type { CloudRunHost } from './cloudRunHost';
import type { CloudLoopResult } from './cloudRunOpts';
import type { CloudLoopState } from './cloudRunState';

/** What the run stashed through its ports for the tail. */
export interface RunStash {
  /** The memory the agent consolidated at run end (`store.commitMemory`). */
  consolidated?: unknown;
}

/** Hand every path this run held back to its peers immediately rather than making them wait out the lease TTL. */
export function releaseLeases(host: CloudRunHost): Promise<void> {
  const { env, db, refs, taskRow } = host;
  return releaseAllForExecution(env, db, refs.tenantId, refs.executionId, coordinationScopeKey(taskRow.id))
    .then(() => undefined)
    .catch((error) => reportCaughtError(error, {
      source: 'application/runtime/cloudRunTail.ts', operation: 'releaseLeases',
      context: { tenantId: refs.tenantId, executionId: refs.executionId, taskId: taskRow.id, error },
    }));
}

/** The state the next durable tick resumes from: the agent's own, plus the host facts it must reuse. */
function resumeStateOf(host: CloudRunHost, run: RunState): CloudLoopState {
  const { spentMillicents, tokensUsed, tokenCap } = host.cost.snapshot();
  return {
    run,
    repoCtx: host.repoCtx,
    ...(host.codeHealthBaseRef !== undefined ? { codeHealthBaseRef: host.codeHealthBaseRef } : {}),
    repoMiss: host.repoMiss,
    routing: host.routing,
    writtenHashes: snapshotWrittenHashes(host.writtenHashes),
    ...(spentMillicents !== undefined ? { spentMillicents } : {}),
    ...(tokensUsed !== undefined ? { tokensUsed } : {}),
    ...(tokenCap !== undefined ? { tokenCap } : {}),
  };
}

/** The last thing the assistant said — what a run that yielded without finishing hands back. */
function lastSaid(state: RunState): string {
  for (let i = state.messages.length - 1; i >= 0; i -= 1) {
    const row = state.messages[i] as { role?: string; content?: unknown };
    if (row.role === 'assistant' && typeof row.content === 'string' && row.content.trim()) return row.content;
  }
  return '';
}

/**
 * The VERIFY, then REMEMBER tail. With a sandbox the project's own declared checks run over the clone (honest exit
 * codes) as a best-effort note; without one the verification is the branch CI the finish gates already polled — a
 * green CI is verified, never a local typecheck that did not happen. Then what the run learned is committed.
 * Neither step may delay or undo the finalize, which IS this run's result.
 */
/** The run's sandbox as the agent's verify executor reads it: `package.json` for the declared scripts, and a basename listing for the lockfile probe. */
export function verifySandboxOf(sandbox: RunSandbox): VerifySandbox {
  return {
    read: async (path) => {
      const r = await sandbox.fs({ op: 'read', path });
      return r.ok && typeof r.content === 'string' ? r.content : null;
    },
    list: async (glob) => (await sandbox.fs({ op: 'list', glob })).paths ?? [],
    onError: (operation, error) => reportCaughtError(error, { source: 'application/runtime/cloudRunTail.ts', operation: `verifySandbox.${operation}`, level: 'warning' }),
  };
}

async function verifyThenRemember(host: CloudRunHost, state: RunState, output: string, stash: RunStash, cancelled: boolean): Promise<InRunVerifyOutcome | undefined> {
  const { env, db, refs, taskRow } = host;
  const where = { source: 'application/runtime/cloudRunTail.ts', context: { tenantId: refs.tenantId, executionId: refs.executionId } };
  // Only the I/O is best-effort (a sandbox that cannot run, a memory write that fails). The bookkeeping around it is not: a
  // programming error here (an unseeded host, a bad shape) must surface rather than silently skip the memory write.
  const consolidated = stash.consolidated as { key?: unknown; content?: unknown } | undefined;
  const codeMap = typeof consolidated?.key === 'string' && typeof consolidated.content === 'string'
    ? { key: consolidated.key, content: consolidated.content }
    : undefined;
  return runEndTail({
    verify: () => cancelled ? undefined : verifyRunWork({
      writtenPaths: host.writtenPaths, declaredChecks: !!host.verify, ciVerified: state.finish.ciVerified,
    }, host.verify ? {
      surface: 'sandbox',
      sandbox: verifySandboxOf(host.verify.sandbox),
      shell: host.verify.shell,
      onShellError: (error) => reportCaughtError(error, { ...where, operation: 'sandboxVerify' }),
    } : {}),
    recordEvents: async (outcome) => {
      if (state.telemetry && outcome.kind === 'ran') tallyVerify(state.telemetry, outcome.mayFinish);
      await recordRunVerifyEvents({ db, tenantId: refs.tenantId, executionId: refs.executionId, ...(refs.cloudAgentRef ? { cloudAgentRef: refs.cloudAgentRef } : {}) }, outcome);
    },
    commitMemory: async (verifyNote) => { await commitRunMemory({
      db, env, tenantId: refs.tenantId, projectId: refs.projectId, ticketId: taskRow.id, executionId: refs.executionId,
      ...(refs.cloudAgentRef ? { cloudAgentRef: refs.cloudAgentRef } : {}),
      summary: output.trim() || `${refs.agentLabel} finished ${taskRow.title}`,
      ...(verifyNote ? { verifyNote } : {}),
      writtenPaths: [...host.writtenPaths],
      // Anchors the run's facts to what it wrote: recall can tell a fact has gone stale once the file changes.
      ...(host.writtenHashes.size ? { writtenFileHashes: snapshotWrittenHashes(host.writtenHashes) } : {}),
      ...(codeMap ? { codeMap } : {}),
    }).catch(reportedFallback(undefined, { ...where, operation: 'commitRunMemory' })); },
  });
}

/** The code map alone, with a short note of why the run stopped — for the hard stops that do not finalize. Best-effort. */
async function commitCodeMap(host: CloudRunHost, state: RunState, why: string, stash: RunStash): Promise<void> {
  const consolidated = stash.consolidated as { key?: unknown; content?: unknown } | undefined;
  if (typeof consolidated?.key !== 'string' || typeof consolidated.content !== 'string') return;
  const { env, db, refs, taskRow } = host;
  await commitRunMemory({
    db, env, tenantId: refs.tenantId, projectId: refs.projectId, ticketId: taskRow.id, executionId: refs.executionId,
    ...(refs.cloudAgentRef ? { cloudAgentRef: refs.cloudAgentRef } : {}),
    summary: `${refs.agentLabel} stopped before finishing ${taskRow.title}: ${why}`,
    writtenPaths: [...state.writtenPaths],
    codeMap: { key: consolidated.key, content: consolidated.content },
  }).catch((error) => reportCaughtError(error, { source: 'application/runtime/cloudRunTail.ts', operation: 'commitCodeMap', context: { executionId: refs.executionId, error } }));
}

/**
 * A steered stop is a cancel: the execution transitions to CANCELLED (so nothing restarts it) and the run lands as cancelled. The cancel IS
 * this run's terminal transition (the Durable Object stops on `cancelled` without a second one), so the run's final tally rides it.
 */
async function cancelOnSteeredStop(host: CloudRunHost, telemetry: RunTally | undefined): Promise<void> {
  if (host.cancel.cancelled()) return; // the row was already cancelled elsewhere — that is what stopped the run
  // The same application use case the cancel API runs (`RuntimeService.cancel`): the row flips to CANCELLED, the runner is told,
  // the audit and the lifecycle narration are written. A Worker surface has no delegation runtime, so it builds the canonical one.
  const runtime = host.opts.delegation?.runtime ?? buildRuntimeService(host.env, host.db);
  const { tenantId, executionId } = host.refs;
  const where = { source: 'application/runtime/cloudRunTail.ts', operation: 'cancelOnSteeredStop', context: { executionId } };
  // The audit row names the PERSON whose steer stopped the run; with none on record the execution itself is the actor.
  const sender = await lastPersonSteerSender(host.db, tenantId, executionId).catch(reportedFallback<string | null>(null, { ...where, operation: 'stopSenderLookup' }));
  await runtime.cancel(executionId, sender ?? `execution:${executionId}`, { telemetry }).catch(reportedFallback(undefined, where));
}

/** Land a run that is over: leases, the sign-off check, verify + memory, then the pull request / teardown. */
async function land(host: CloudRunHost, state: RunState, output: string, cancelled: boolean, stash: RunStash): Promise<CloudLoopResult> {
  const { env, db, refs, opts, taskRow } = host;
  for (const path of state.writtenPaths) host.writtenPaths.add(path);
  // Terminal: the leases go back now. Released here (not on a deferred tick) because a multi-tick
  // read→edit→write sequence is only safe while the agent keeps its leases across ticks.
  await releaseLeases(host);

  // The step cap is a safety limit, never an evidence bypass: without the required reviewer verdict the run
  // fails and leaves the slot open for retry/escalation; it must not finalize as successful acceptance.
  if (opts.requiredSignoff && !state.finish.reviewVerdictRecorded) {
    return { ok: false, output: missingReviewVerdictMessage(opts.requiredSignoff), cancelled, finished: true };
  }
  // Rehearsal / a sub-agent: nothing may be shipped, closed or summarised onto the real ticket.
  if (opts.suppressFinalize) return { ok: true, output, cancelled, finished: true };

  const verify = await verifyThenRemember(host, state, output, stash, cancelled);
  const fin = await finalizeCloudRun(env, db, {
    tenantId: refs.tenantId, cloudAgentRef: refs.cloudAgentRef, executionId: refs.executionId, taskRow, agentLabel: refs.agentLabel,
    repoCtx: host.repoCtx, repoMiss: host.repoMiss, writtenPaths: host.writtenPaths, finalOutput: output, cancelled, ciVerified: state.finish.ciVerified,
  });
  // MEM-07: the run is now durably complete. A VERIFIED completion becomes ONE outcome learning (the projection refuses an
  // unverified or self-reported one, and a re-delivered completion finds its key taken). Best-effort: never the run's result.
  // A verified completion that learned also queues the task's failures it remediated (MEM-08).
  if (!cancelled && fin.ok) {
    await learnLandedCloudRun(outcomeLearningSeamDeps(env, db), {
      tenantId: refs.tenantId, projectId: refs.projectId, taskId: refs.taskId, taskTitle: taskRow.title, executionId: refs.executionId,
      summary: output.trim() || `${refs.agentLabel} finished ${taskRow.title}`,
      ciVerified: state.finish.ciVerified === true, verify, prOpened: fin.prOpened, completedAt: new Date(),
    });
  }
  const assignment = cloudAssignedWork(host);
  if (!cancelled && assignment) {
    const evidence = fin.prOpened
      ? [{ id: assignment.id, status: 'in_review' as const, detail: 'This execution opened a pull request for the ticket' }]
      : [];
    state.work = applyWorkEvidence(state.work ?? [assignment], evidence);
  }
  return { ok: fin.ok, noChanges: fin.noChanges, output: fin.output, cancelled, finished: true };
}

/**
 * Map the agent's outcome to the cloud's result and, on a terminal one, land the run. A terminal result carries the run's final tally
 * (`RunState.telemetry`) - or, for a steered stop, the cancel carries it; the terminal transition hands it to the ONE outcome-row writer (`cloudOutcomeRow`), which records the row with
 * the status the execution LANDED with - a missing sign-off, a breaker that lands COMPLETED, a steered stop and a rehearsal that spent its
 * step budget all differ from what the agent settled on. A run that goes on (paused, a durable tick that yielded) carries none; an
 * exception the Durable Object re-arms throws before it gets here.
 */
export async function settleCloudRun(
  host: CloudRunHost, outcome: RunOutcome, stash: RunStash, model: CloudModelPort,
  workflow?: { events: EventSink; scope: WorkflowScope },
): Promise<CloudLoopResult> {
  // A durable yield hands back a cursor. Only the terminal tick maps and delivers a final result.
  const terminal = outcome.kind === 'finished' || outcome.kind === 'failed';
  const map = () => mapOutcome(host, outcome, stash, model);
  const result = terminal && workflow ? await measureWorkflow(workflow.events, workflow.scope, 'outcome', map) : await map();
  const deliver = () => attachTerminalTally(host, outcome, result);
  return terminal && workflow ? measureWorkflow(workflow.events, { ...workflow.scope, operation: 'host_settle' }, 'settle', deliver) : deliver();
}

async function attachTerminalTally(host: CloudRunHost, outcome: RunOutcome, result: CloudLoopResult): Promise<CloudLoopResult> {
  if (!result.finished) return result;
  // The run's own trace and its efficiency report: the SAME object the settle computed (`RunOutcome.evidence`), never recomputed
  // here, so the cloud row and the run's own outcome row cannot disagree. A steered stop keeps it too: the runner hands it to the
  // cancel's cleanup, so a stopped run's trace is still recorded.
  const settled = outcome.kind === 'finished' || outcome.kind === 'failed' ? outcome.evidence : undefined;
  const carried: CloudLoopResult = settled ? { ...result, evidence: settled } : result;
  // A steered stop's tally already rode `RuntimeService.cancel` (it IS that run's terminal transition): only a result the caller
  // lands itself carries it, so there is exactly one path from the tally to the outcome row.
  if (result.cancelled || !outcome.state.telemetry) return carried;
  const assignment = host.opts.delegation?.spec ? cloudAssignedWork(host) : undefined;
  if (assignment) {
    const wrote = result.ok && outcome.kind === 'finished' && host.writtenHashes.size > 0;
    if (wrote) {
      // Persist before the child's execution is marked completed, so the owner can read
      // evidence as soon as the live-child hold clears, including after a runner restart.
      await recordCloudToolEvent(host.db, {
        ...host.refs, toolName: CHILD_WORK_RECORDED, category: 'run', detail: { taskId: assignment.id },
      });
    }
    outcome.state.work = applyWorkEvidence(outcome.state.work ?? [assignment], wrote
      ? [{ id: assignment.id, status: 'in_review', detail: 'Child wrote changes for owner review' }]
      : []);
  }
  const work = evaluateRunWork(outcome.state);
  // The trace rides the SAME terminal result as the tally, to the ONE outcome writer.
  return { ...carried, telemetry: { ...outcome.state.telemetry, ...(work ? { work } : {}) } };
}

async function mapOutcome(host: CloudRunHost, outcome: RunOutcome, stash: RunStash, model: CloudModelPort): Promise<CloudLoopResult> {
  switch (outcome.kind) {
    case 'failed': {
      // Not a model-transport failure: a platform eviction (or any thrown port) is not the run's failure. Re-thrown so
      // the Durable Object re-arms an eviction exactly as before; the adapter hands the leases back first.
      if (outcome.cause !== undefined && !(outcome.cause instanceof ModelTransportError)) throw outcome.cause;
      if (isRunCancelled(outcome)) {
        await cancelOnSteeredStop(host, outcome.state.telemetry);
        return land(host, outcome.state, '', true, stash);
      }
      if (outcome.blocker) {
        const { db, refs } = host;
        await releaseLeases(host);
        await revokeRunPrincipal(db, refs.tenantId, refs.executionId).catch(reportedFallback(undefined, {
          source: 'application/runtime/cloudRunTail.ts', operation: 'revokeBlockedRunPrincipal',
          context: { executionId: refs.executionId, tenantId: refs.tenantId },
        }));
        const output = redactThenCap(outcome.reason, RUN_BLOCKER_REASON_MAX);
        // The agent's report names its kind as `reason`; the run's settled reason is the blocker's reason.
        const { reason: kind, evidence, nextAction } = outcome.blocker;
        return { ok: false, output, cancelled: false, finished: true, blocker: createRunBlocker({ kind, reason: output, evidence, nextAction }) };
      }
      // The failure breaker or the step budget ended the run, or the stall policy gave up: it lands with its notice.
      // The notice is the run's output, as the old engine's `loop.output` was: the finalize reports it alongside what was committed.
      if (outcome.exhausted) return land(host, outcome.state, outcome.reason, false, stash);
      // Containment and a gateway failure the policy did not route around: terminal WITHOUT finalize or lease release —
      // but what the run read is still worth mapping for the next run on that area.
      const gateway = await model.flushFailure();
      await commitCodeMap(host, outcome.state, gateway ?? outcome.reason, stash);
      return { ok: false, output: gateway ?? outcome.reason, cancelled: false, finished: true };
    }
    case 'paused':
      // Paused on a human question — not finalized (no PR, not terminal): the surface parks the run until it is answered.
      return {
        ok: true, output: '', cancelled: false, finished: false,
        awaitingInput: { approvalId: outcome.approvalId, question: outcome.question },
        state: resumeStateOf(host, outcome.state),
      };
    case 'yielded':
      // The per-tick budget is spent but the run isn't done: hand back the resume state WITHOUT shipping.
      if (host.opts.deferFinalize) return { ok: true, output: '', cancelled: false, finished: false, state: resumeStateOf(host, outcome.state) };
      // A bounded invocation that is not durable (a rehearsal) ends here with what the run said last.
      return land(host, outcome.state, lastSaid(outcome.state), false, stash);
    case 'finished':
      return land(host, outcome.state, outcome.output, false, stash);
  }
}
