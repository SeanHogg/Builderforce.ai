/**
 * "Convert with agent" — one scoped cloud run over the routes the rules could not
 * convert.
 *
 * No new runner: it is the path every human-directed agent action already takes
 * (the Insights "fix" is the model) — a ticket carrying the brief, then
 * `dispatchCloudRunForTask` with `force`, which applies the cloud-run cap, the
 * workspace switch and the default-agent resolution like any other run. The brief
 * points the agent at the `server-to-handlers` skill (the handler vocabulary) and
 * gives it each route's source and hash.
 *
 * The agent never writes a live handler: it writes PROPOSALS under
 * `.builderforce/conversion/proposed/` — the only path its run may write, enforced
 * by the run host, not just asked for in the brief — which `validateProposal.ts`
 * gates before a person sees them and `apply.ts` writes only once that person
 * approves.
 */

import type { Env } from '../../../env';
import type { Db } from '../../../infrastructure/database/connection';
import { TaskType } from '../../../domain/shared/types';
import { TaskService } from '../../task/TaskService';
import { taskCreatedHook, type TaskCreatedHook } from '../../task/taskCreationHook';
import { TaskRepository } from '../../../infrastructure/repositories/TaskRepository';
import { ProjectRepository } from '../../../infrastructure/repositories/ProjectRepository';
import { dispatchCloudRunForTask, dispatchError } from '../../runtime/dispatchCloudRun';
import { humanDirected, stampExecutionAuthority } from '../../runtime/executionAuthority';
import { composeDispatcherLabel } from '../../runtime/dispatcherLabel';
import { buildRuntimeService } from '../../../buildRuntimeService';
import type { ServerAgentRefusalReason } from '@builderforce/creation-canvas-contract';
import type { ActorIdentity } from '../../activity/activityLog';
import { resolveDefaultRepoForProject } from '../../repos/resolveDefaultRepo';
import { reportCaughtError } from '../../observability/caughtErrorReporter';
import { stampRunWritePaths } from '../../runtime/cloudAgent/runWritePaths';
import { collectionsUsedBy } from './collections';
import { claimConversionTask, CONVERSION_WRITE_PATHS } from './conversionRunLock';
import { CONVERTED_COLLECTION_RULE, CONVERTED_STEP_KINDS, SERVER_TO_HANDLERS_SKILL } from './convertedSteps';
import { handlerRouteFor } from './naming';
import { PROPOSALS_DIR, type ConversionPlan } from './types';

/** The ticket body: what to convert, where to write, and the rules it is checked against. */
export function conversionBrief(plan: ConversionPlan): { title: string; description: string } | null {
  const pending = plan.routes.filter((r) => r.outcome.status === 'needsAgent');
  if (pending.length === 0) return null;
  const sections = pending.map((r) => {
    const name = r.outcome.status === 'needsAgent' ? r.outcome.handlerName : '';
    const reason = r.outcome.status === 'needsAgent' ? r.outcome.reason : '';
    return [
      `### ${r.method} ${r.path}  →  ${PROPOSALS_DIR}${name}.json`,
      `- source: ${r.file}:${r.line}`,
      `- handler route: ${handlerRouteFor(r.path)} (method ${r.method})`,
      `- bodyHash: ${r.bodyHash}`,
      `- why the rules could not convert it: ${reason}`,
      '```',
      r.snippet,
      '```',
    ].join('\n');
  });
  // The `srv-` names the plan already assigned (its rule handlers'), so the agent's
  // proposals share the converted routes' data instead of inventing a second store.
  const assigned = collectionsUsedBy(plan.routes.flatMap((r) => (r.outcome.status === 'rule' ? [r.outcome.document] : []))).map((c) => c.name);
  return {
    title: `Convert ${pending.length} server route${pending.length === 1 ? '' : 's'} to hosted handlers`,
    description: [
      `This project has a hand-written ${plan.inventory.framework} server (${plan.inventory.entry}). Builderforce does not host server code;`,
      'its routes run on the hosted site only as declarative handlers. Convert each route below into ONE handler document.',
      '',
      `First load the \`${SERVER_TO_HANDLERS_SKILL}\` skill (skills.read) and follow it exactly: it is the handler vocabulary.`,
      `Write each proposal to the path given, and NOTHING under handlers/ — proposals are checked and approved by a person first.`,
      'Every proposal must carry `"source": { "file", "line", "bodyHash", "by": "agent" }` with the values given here.',
      `Allowed step kinds: ${CONVERTED_STEP_KINDS.join(', ')}. ${CONVERTED_COLLECTION_RULE}`,
      assigned.length > 0
        ? `Collections this plan already uses: ${assigned.join(', ')}. Use these exact names for the same data.`
        : 'No collection is assigned yet: name each one `srv-<array name>`.',
      'If a route cannot be expressed in the vocabulary, write no proposal for it and say why in your summary.',
      '',
      ...sections,
    ].join('\n'),
  };
}

export type ConversionRunOutcome =
  /**
   * `refusal`: a code the panel translates (round 7, L11) — set when the dispatcher would
   * not start the run. `refusalDetail`: the dispatcher's own (English) sentence, for the
   * activity log; never shown in place of the translated reason.
   */
  | { ok: true; taskId: number; executionId: number | null; refusal: ServerAgentRefusalReason | null; refusalDetail: string | null }
  | { ok: false; status: 409; reason: string; code?: ServerAgentRefusalReason };

/**
 * Create the ticket and start the run. The run may write ONLY under
 * {@link PROPOSALS_DIR}: the allowlist is stored on the ticket itself
 * (`tasks.write_paths`), so every execution of it — whoever dispatches it — is scoped,
 * and the cloud run host refuses every other write (`runtime/cloudAgent/runWritePaths.ts`).
 *
 * Refused while an earlier conversion run is still working, and for a project that
 * codes against a linked repository (`repo-backed`): such a run commits to the ticket
 * branch, and conversion reads proposals from the project's workspace only. A ticket
 * whose run could not be started is archived, so nothing picks it up later.
 */
export async function launchConversionAgent(args: {
  env: Env;
  db: Db;
  tenantId: number;
  projectId: number;
  actor: ActorIdentity;
  actorId: string | null;
  plan: ConversionPlan;
}): Promise<ConversionRunOutcome> {
  const brief = conversionBrief(args.plan);
  if (!brief) return { ok: false, status: 409, reason: 'Every route is already convertible without the agent' };
  if (await resolveDefaultRepoForProject(args.db, args.tenantId, args.projectId)) {
    return {
      ok: false, status: 409, code: 'repo-backed',
      reason: 'This project codes against a linked repository, so an agent would commit its proposals to a branch that conversion does not read',
    };
  }
  // The open-run check and the ticket's creation are one locked step (`claimConversionTask`).
  // The creation-attribution hook is NOT run inside that transaction: it swallows its own
  // failures, and a swallowed failed statement leaves the transaction aborted — Postgres
  // then turns COMMIT into a silent ROLLBACK, and the claim would report a ticket that
  // does not exist. Its input is captured here and recorded once the ticket is committed.
  const created: { info: Parameters<TaskCreatedHook>[0] | null } = { info: null };
  const claim = await claimConversionTask(args.db, args.tenantId, args.projectId, async (tx) => {
    const service = new TaskService(
      new TaskRepository(tx), new ProjectRepository(tx),
      undefined, undefined, undefined, undefined, undefined, async (info) => { created.info = info; },
    );
    // The write scope is stored in the SAME insert that creates the ticket: there is no
    // moment the ticket exists unscoped, and no later step that can fail and leave it so.
    const task = await service.createTask({
      projectId: args.projectId,
      title: brief.title,
      description: brief.description,
      taskType: TaskType.TASK,
      createdBy: args.actor,
      createdVia: 'server_conversion',
      writePaths: CONVERSION_WRITE_PATHS,
    }, args.tenantId);
    return Number(task.toPlain().id);
  });
  if (!claim.ok) return { ok: false, status: 409, code: 'already-running', reason: `A conversion run is already working on this project (task ${claim.open})` };
  const taskId = claim.taskId;
  if (created.info) {
    await taskCreatedHook(args.db, args.env)(created.info).catch((error: unknown) => {
      reportCaughtError(error, { source: 'application/backend/serverConversion/agentRun.ts', operation: 'recordConversionTaskCreated', context: { taskId } });
    });
  }
  const tasks = new TaskService(
    new TaskRepository(args.db), new ProjectRepository(args.db),
    undefined, undefined, undefined, undefined, undefined, taskCreatedHook(args.db, args.env),
  );

  const deferred: Promise<unknown>[] = [];
  const outcome = await dispatchCloudRunForTask(args.env, args.db, buildRuntimeService(args.env, args.db), (p) => { deferred.push(Promise.resolve(p)); }, {
    taskId,
    tenantId: args.tenantId,
    // Also on the payload: a sub-agent's payload inherits it (`cloudChildSpec.childPayload`).
    payload: stampRunWritePaths(stampExecutionAuthority('{}', humanDirected(args.actorId, 'Server conversion')), CONVERSION_WRITE_PATHS),
    submittedBy: composeDispatcherLabel('server-conversion', 'publish'),
    force: true,
  }).catch(dispatchError);
  await Promise.allSettled(deferred);
  // Refused or thrown: no run holds the ticket, and an open one would be picked up later
  // by whatever dispatches tickets — so it is archived. Reported, never thrown: the
  // person is told the refusal either way.
  if (outcome.executionId === null) {
    await tasks.archiveMany(args.tenantId, [taskId], true).catch((error) => {
      reportCaughtError(error, { source: 'application/backend/serverConversion/agentRun.ts', operation: 'archiveRefusedConversionTask', context: { taskId } });
    });
  }
  const refused = outcome.executionId === null;
  return {
    ok: true, taskId, executionId: outcome.executionId,
    refusal: refused ? 'run-refused' : null,
    refusalDetail: refused ? outcome.refusal?.message ?? null : null,
  };
}
