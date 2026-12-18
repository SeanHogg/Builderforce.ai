/**
 * prdRevision — what a run may WRITE back to its ticket's PRD: the one revision writer (append a
 * signed note / rewrite one section), the per-run directive record and the agent's `prd.write`
 * capability. Landing the change on the branch is `prdLanding`. Split out of `prd.ts`.
 */
import { reportCaughtError } from '../../observability/caughtErrorReporter';
import { appendTaskPrdRevision, editTaskPrdSection } from '../../prd/taskPrd';
import { landPrdChange } from './prdLanding';
import type { PrdUpdateResult, PrdWriteCapability } from '@builderforce/agent-tools';
import type { Env } from '../../../env';
import type { Db } from '../../../infrastructure/database/connection';
import { errorMessageOf } from '../../../domain/shared/errors';

/**
 * Per-run PRD write-back: record a user directive (a steer to a running run, or a
 * follow-up that starts a new run) as a dated, signed revision on the task's PRD,
 * then land it on the ticket branch. This is what makes the PRD "update per run"
 * instead of being frozen at first draft. Best-effort — never blocks the steer/run.
 */
export async function recordPrdDirective(
  env: Env,
  db: Db,
  args: { executionId: number; tenantId: number; projectId: number; taskId: number; taskTitle: string; agentLabel: string; directive: string },
): Promise<void> {
  await writeTaskPrdRevision(env, db, {
    ...args, mode: 'append', content: args.directive,
    message: (branch) => branch
      ? `📝 ${args.agentLabel} recorded your direction in the PRD and committed the revision to branch \`${branch}\`. See the PRD tab + Changes.`
      : `📝 ${args.agentLabel} recorded your direction as a PRD revision (saved to the PRD tab).`,
  });
}

/**
 * THE ONE PRD write-back a RUN performs — used by the human-steer directive above and
 * by the agent's own `update_prd` tool ({@link buildPrdCapability}).
 *
 * Both are the same two steps: persist through the shared `specs` writer in
 * `application/prd/taskPrd` (append a signed revision, or rewrite one `##` section),
 * then land the new body on the ticket branch through `landPrdChange` — the
 * single commit/record/notify path the first draft also uses. Only the timeline
 * message differs, so that is the parameter; there is no second PRD writer anywhere.
 */
async function writeTaskPrdRevision(
  env: Env,
  db: Db,
  args: {
    executionId: number; tenantId: number; projectId: number; taskId: number; taskTitle: string;
    agentLabel: string;
    /** 'append' adds a signed revision block; 'section' rewrites one `## ` section. */
    mode: 'append' | 'section';
    /** The note (append) or the section's complete new body (section). */
    content: string;
    /** Required for 'section': the heading to replace. */
    heading?: string;
    message?: (branch: string | null) => string;
  },
): Promise<PrdUpdateResult> {
  const content = args.content.trim();
  if (!content) return { ok: false, error: 'content is required' };
  const isoTimestamp = new Date().toISOString();

  let prd: string;
  let section: string | undefined;
  if (args.mode === 'section') {
    const heading = (args.heading ?? '').trim();
    if (!heading) return { ok: false, error: 'section is required when mode is "section"' };
    const edited = await editTaskPrdSection(db, {
      taskId: args.taskId, tenantId: args.tenantId, agentLabel: args.agentLabel,
      heading, body: content, isoTimestamp,
    });
    if (!edited.ok) {
      if (edited.reason === 'section_not_found') {
        return {
          ok: false, mode: 'section', sections: edited.sections ?? [],
          error: `this PRD has no section "${heading}". Retry with one of the headings listed in \`sections\`, or use mode "append".`,
        };
      }
      return {
        ok: false, mode: 'section',
        error: edited.reason === 'no_prd'
          ? 'this ticket has no PRD yet, so there is no section to correct — use mode "append" to record the note instead.'
          : 'the PRD could not be saved; try again, or record the note in your finish summary.',
      };
    }
    prd = edited.prd;
    section = edited.section;
  } else {
    const revised = await appendTaskPrdRevision(db, {
      taskId: args.taskId, tenantId: args.tenantId, projectId: args.projectId,
      agentLabel: args.agentLabel, directive: content, executionId: args.executionId, isoTimestamp,
    });
    if (!revised) return { ok: false, mode: 'append', error: 'the PRD revision could not be saved' };
    prd = revised.prd;
  }

  const branch = await landPrdChange(env, db, {
    executionId: args.executionId, tenantId: args.tenantId, taskId: args.taskId, taskTitle: args.taskTitle,
    prd, agentLabel: args.agentLabel, isUpdate: true,
    message: args.message ?? ((b) => (b
      ? `📝 ${args.agentLabel} updated the ticket PRD (${section ? `section "${section}"` : 'new note'}) and committed it to branch \`${b}\`. See the PRD tab + Changes.`
      : `📝 ${args.agentLabel} updated the ticket PRD (${section ? `section "${section}"` : 'new note'}) — saved to the PRD tab.`)),
  });

  return {
    ok: true,
    mode: args.mode === 'section' ? 'section' : 'append',
    ...(section ? { section } : {}),
    ...(branch ? { branch } : {}),
    note: args.mode === 'section'
      ? `Section "${section}" rewritten and signed. Every later run on this ticket now reads your version.`
      : 'Recorded as a dated, signed revision on the ticket PRD. Every later run on this ticket reads it.',
  };
}

/**
 * The `prd.write` backing for a run — one factory, so the durable loop's provider and
 * the container/Actions relay op are the SAME code path rather than two that agree
 * today. Never throws: a PRD write must not be able to kill a run.
 */
export function buildPrdCapability(
  env: Env,
  db: Db,
  ctx: { executionId: number; tenantId: number; projectId: number; taskId: number; taskTitle: string; agentLabel: string },
): PrdWriteCapability {
  const write = async (mode: 'append' | 'section', content: string, heading?: string): Promise<PrdUpdateResult> => {
    try {
      return await writeTaskPrdRevision(env, db, { ...ctx, mode, content, ...(heading ? { heading } : {}) });
    } catch (error) {
      reportCaughtError(error, { source: 'application/runtime/cloudAgent/prdRevision.ts', operation: 'buildPrdCapability', context: { details: { tenantId: ctx.tenantId, executionId: ctx.executionId, mode, error } } });
      return { ok: false, mode, error: errorMessageOf(error) };
    }
  };
  return {
    append: (note) => write('append', note),
    editSection: (heading, body) => write('section', body, heading),
  };
}
