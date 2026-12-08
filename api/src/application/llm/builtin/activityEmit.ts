/**
 * The unified audit-stream emit every mutating built-in tool run reaches. Extracted verbatim from
 * `builtinMcpService.ts`.
 */

import { reportCaughtError } from '../../observability/caughtErrorReporter';
import { type Db } from '../../../infrastructure/database/connection';
import { type Env } from '../../../env';
import { recordActivity, resolveHumanActor, SYSTEM_ACTOR } from '../../activity/activityLog';

/** Canonical verbs for the common mutating tools so an MCP-driven change reads the
 *  same on the audit timeline as its HTTP-route twin; the rest fall back to the
 *  dotted tool id (still readable, e.g. "portfolios.create"). */
export const MCP_VERB: Record<string, string> = {
  'tasks.create': 'task.created', 'tasks.update': 'task.updated', 'tasks.move': 'task.moved', 'tasks.delete': 'task.deleted',
  // kanban.signoff / kanban.assess_resource self-emit at their HTTP routes (see SELF_EMITTING_TOOLS).
  'objectives.create': 'okr.objective_created', 'objectives.update': 'okr.objective_updated', 'objectives.delete': 'okr.objective_deleted',
  'key_results.create': 'okr.kr_created',
  'marketplace.publish_ticket': 'gig.published', 'marketplace.unpublish_ticket': 'gig.unpublished',
  'jobs.create': 'job.posted', 'proposals.evaluate': 'proposal.evaluated', 'proposals.shortlist': 'proposal.shortlisted',
  'proposals.decline': 'proposal.declined', 'meetings.schedule': 'meeting.scheduled',
  'deliverables.evaluate': 'deliverable.evaluated', 'deliverables.set_status': 'deliverable.updated',
};

/** Best-effort audit emit for a mutating built-in tool — the ONE place every
 *  MCP-/Brain-/agent-driven mutation (OKR, portfolio, brain-created ticket, …)
 *  reaches the unified activity log. Never throws. */
/** Tools whose replayed HTTP route now records its OWN (richer, role-attributed)
 *  activity — skip the generic wrapper emit for them to avoid a double entry. */
export const SELF_EMITTING_TOOLS = new Set(['kanban.signoff', 'kanban.assess_resource']);

/**
 * Canonical `target_type` for a tool's domain, where the tool's dotted prefix is the
 * PLURAL of the entity its HTTP twin records.
 *
 * Without this the naive `tool.split('.')[0]` filed an MCP-created ticket under
 * `target_type='tasks'` while the HTTP route (`emitTaskActivity`) writes `'task'` — so
 * a per-ticket audit query (`?targetType=task&targetId=<id>`) silently returned ONLY
 * human-created tickets and none of the agent/AI-Manager-created ones. Agent-authored
 * work was effectively invisible to the audit stream, which is exactly the blindness
 * the ticket-lifecycle ledger exists to remove. Canonicalizing here keeps the MCP and
 * HTTP writers on ONE vocabulary instead of two that silently disagree.
 */
export const MCP_TARGET_TYPE: Record<string, string> = {
  tasks: 'task', projects: 'project', specs: 'spec', objectives: 'objective',
  key_results: 'key_result', portfolios: 'portfolio', initiatives: 'initiative',
  incidents: 'incident', jobs: 'job', proposals: 'proposal', meetings: 'meeting',
  deliverables: 'deliverable', docs: 'doc', roadmap: 'roadmap_item',
};

export async function emitBuiltinToolActivity(env: Env, db: Db, tenantId: number, userId: string | null | undefined, tool: string, result: unknown): Promise<void> {
  if (SELF_EMITTING_TOOLS.has(tool)) return;
  try {
    const actor = userId ? await resolveHumanActor(env, db, tenantId, userId) : SYSTEM_ACTOR;
    const r = (result && typeof result === 'object') ? (result as Record<string, unknown>) : null;
    const targetId = r && (typeof r.id === 'string' || typeof r.id === 'number') ? r.id : null;
    const label = r ? ((r.title ?? r.name ?? null) as string | null) : null;
    const [domain] = tool.split('.');
    await recordActivity(env, db, {
      tenantId,
      projectId: r && typeof r.projectId === 'number' ? r.projectId : null,
      actor,
      verb: MCP_VERB[tool] ?? tool,
      targetType: (domain ? MCP_TARGET_TYPE[domain] ?? domain : null),
      targetId,
      targetLabel: label,
      summary: `${tool}${label ? `: ${label}` : ''}`.slice(0, 300),
      metadata: { via: 'mcp', tool },
    });
  } catch (error) { /* best-effort audit */
    reportCaughtError(error, { source: "application/llm/builtinMcpService.ts", operation: "emitBuiltinToolActivity" });
  }
}
