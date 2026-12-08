/**
 * The cloud run's PRD and workspace surface — what an agent READS about its
 * ticket, and how what it writes lands in the repo.
 *
 * Split out of `cloudAgentEngine.ts` alongside `agent.ts` and `routing.ts` — see
 * `agent.ts` for why the 4,117-line original was broken up. Further split by responsibility:
 *
 *  • `workspaceContext` — what the run is TOLD (the repo listing, branch diff, brief).
 *  • `prdLanding` — how a PRD change becomes a real repo change (commit / record / notify).
 *  • `prdRevision` — what the run may WRITE back (directive, `prd.write` capability).
 *
 * This module keeps {@link ensureTaskPrd} (resolve-or-draft the PRD a run works against) and is
 * the stable public path for all of the above.
 */
import { integrationCredentialSecret } from '../../integrations/integrationCredentialSecret';
import { reportCaughtError } from '../../observability/caughtErrorReporter';
import { ensureTaskPrdRecord, findTaskPrimarySpec } from '../../prd/taskPrd';
import { agentCommitSubject, type AgentCommitRun } from '../agentCommitMarker';
import { loadWorkspaceContext, workspaceBriefForPrd } from './workspaceContext';
import { landPrdChange } from './prdLanding';
import type { Env } from '../../../env';
import type { Db } from '../../../infrastructure/database/connection';

export { loadWorkspaceContext, workspaceBriefForPrd } from './workspaceContext';
export type { WorkspaceContext } from './workspaceContext';
export { recordTaskFileChange } from './prdLanding';
export { recordPrdDirective, buildPrdCapability } from './prdRevision';

/**
 * Task-scoped PRD. Each TASK has its own PRD (via the `task_specs` link), drafted
 * with an attribution header naming the authoring agent (downstream agents append
 * their own attributed updates). The PRD is:
 *   • persisted to its task-scoped spec (PRD tab),
 *   • recorded as an agent-attributed `PRD.md` change (Changes tab),
 *   • committed to the ticket's git branch as a pending change (branch + PR),
 *     via the provider API so it works even on the cloud (no-runtime) path.
 */
/**
 * Resolve the PRD a run works against.
 *
 * Exported for its `readOnly` invariant, which is load-bearing for rehearsal and
 * otherwise untestable: the write path here is the single biggest escaping effect in
 * run PREP (it commits to a real branch), and it runs above the seam the shadow
 * provider decorates. A test pins that `readOnly` never reaches it.
 */
export async function ensureTaskPrd(
  env: Env,
  db: Db,
  executionId: number,
  taskRow: { title: string; description: string | null },
  tenantId: number,
  projectId: number,
  taskId: number,
  agentLabel: string,
  model: string | undefined,
  /**
   * REHEARSAL: read an existing PRD, never create one.
   *
   * Without this a rehearsal would draft a PRD (paid LLM call), persist a `specs`
   * row, COMMIT `PRD.md` to the real ticket branch, record a `task_file_changes`
   * row and notify the execution stream — four escaping effects, before the shadow
   * provider has intercepted anything. The shadow decorator wraps the LOOP; prep runs
   * before it, so the read-only decision has to be made here.
   */
  readOnly = false,
): Promise<string> {
  if (readOnly) {
    const existing = await findTaskPrimarySpec(db, taskId).catch(() => null);
    return existing?.prd?.trim() ?? '';
  }
  // Skip the extra workspace I/O when a PRD already exists — host-delivered
  // runs call this on every dispatch, and a reuse must stay a cheap read.
  const existing = await findTaskPrimarySpec(db, taskId).catch(() => null);
  if (existing?.prd?.trim()) return existing.prd.trim();

  // Ground a FIRST draft in the bound repo snapshot (REST tree/diff — there is
  // no git clone on the durable path). Best-effort: a snapshot miss falls back
  // to title+description, same as before this hoist.
  let description = taskRow.description;
  try {
    const workspace = await loadWorkspaceContext(env, db, integrationCredentialSecret(env), tenantId, taskId);
    const brief = workspaceBriefForPrd(workspace);
    if (brief) {
      description = [taskRow.description?.trim(), brief].filter(Boolean).join('\n\n') || null;
    }
  } catch (error) {
    reportCaughtError(error, {
      source: 'application/runtime/cloudAgent/prd.ts',
      operation: 'ensureTaskPrd',
      context: { logMessage: '[cloud-prd] workspace snapshot for first draft failed', details: { tenantId, taskId, error } },
    });
  }

  // Shared generate→persist→link core (reused by the on-demand endpoint + swimlane gate).
  const ensured = await ensureTaskPrdRecord(db, env, { taskId, tenantId, projectId, title: taskRow.title, description, agentLabel, model });
  if (!ensured) return '';
  const { prd, status } = ensured;
  if (status === 'reused') return prd; // already had a PRD — no new commit/notification

  await landPrdChange(env, db, {
    executionId, tenantId, taskId, taskTitle: taskRow.title, prd, agentLabel,
    isUpdate: status === 'updated',
    message: (branch) => branch
      ? `📝 ${agentLabel} drafted the PRD and committed it to branch \`${branch}\` (pending change — included in this task's single PR). See the PRD tab + Changes.`
      : `📝 ${agentLabel} drafted the PRD (saved to the PRD tab).`,
  });
  return prd;
}

/** The commit subject a run's own write lands under, so a repo history says which
 *  ticket, which RUN and which agent produced the change (`agentCommitMarker.ts`). */
export function agentCommitMessage(verb: string, path: string, run: AgentCommitRun, agentLabel: string, suffix = ''): string {
  return agentCommitSubject(verb, path, run, agentLabel, suffix);
}
