/**
 * RUN ONE CANVAS AGENT TOOL ON A BOARD'S PERSISTED GRAPH (WC-G022).
 *
 * The canvas tools an agent is granted (`canvas.objects.add` …, `@builderforce/creation-canvas-contract`) used to run only
 * inside a browser tab that had the canvas open. This is the same vocabulary served from the API: it loads the board,
 * applies the call with the contract's pure reducer (`applyCanvasBoardTool` — the one owner of what each tool means on a
 * stored graph, behind the same authoring gates the Brain applies), and writes the result through `rewriteBoardGraph`
 * (the one server-side board rewrite: revision race, snapshot, and the `canvas.changed` room broadcast that makes an open
 * tab adopt the change live).
 *
 * ── AUTHORIZATION, ALL HERE (the HTTP route and the MCP built-in both come through this function) ──
 *  1. Tenant + board role: the caller must hold the board (`requireSessionRole`) — `viewer` to read, `editor` to write.
 *     A caller with no person behind it (no `userId`) holds no board role and is refused.
 *  2. The agent's grant is the STORED MANIFEST's: when a call names an agent, its granted `canvas.*` tools are read from
 *     the session's app manifest (`sessionWorkforceOrgOf`, through the one manifest port), never from the request. An agent the manifest does not
 *     declare, or a tool it does not grant, is refused. Grants the client sends are not an input.
 *     Manifest-grant enforcement therefore applies when the caller NAMES its agent. A call with no agent is a person's (the HTTP
 *     route) or an MCP client's, gated by the board role alone, and its write is attributed to that person, not to an agent.
 *     An agent ASSIGNED to the session (`agents/`) is limited further, whichever door it came through: every object the call
 *     would read or change is checked against its saved access, inside the write itself. `ask` raises an approval instead of
 *     writing; the approved call comes back here with `approved` and is checked again.
 *  3. Autonomy: a removal by an agent whose workforce needs a person (autonomy other than `autonomous`, or the tool listed in
 *     `approvals`) is recorded on the object as pending and not applied.
 */
import type { Db } from '../../infrastructure/database/connection';
import type { Env } from '../../env';
import {
  canvasAgentToolOf,
  applyCanvasBoardTool,
  isCanvasAgentToolKey,
  objectsKeepingSystemNames,
  type CanvasAgentToolRefusalCode,
} from '@builderforce/creation-canvas-contract';
import type { WorkforceOrg } from '@builderforce/agent-workforce/org';
import { sessionManifestSourceFor, type ManifestSource } from '../workspace/manifestSource';
import { sessionWorkforceOrgOf } from './sessionWorkforceOrg';
import { requireSessionRole, type SessionRole } from '../creation/sessionAccess';
import { rewriteBoardGraph } from './rewriteBoardGraph';
import { applyAsAssignedAgent, type AssignedAgentOutcome, type CanvasTouch } from './agents/applyAsAssignedAgent';
import { assignmentsOfCaller, authorityOf, removalNeedsPerson, responsiblePerson, type CanvasAuthorityDeps } from './agents/canvasCallAuthority';
import { findSessionAgents } from './agents/sessionAgentAssignments';
import { requestCanvasEdit, type CanvasEditAsk } from './agents/requestCanvasEdit';

export { removalNeedsPerson };

/** The agent a call is attributed to: its id as the manifest declares it, or its assignment's ref. Its grants are read from storage, not sent. */
export interface AgentCanvasToolCaller {
  id: string;
  name?: string;
  /** The session-agent run this call belongs to (`agents/runs/canvasToolInRun.ts` has checked it is the caller's and running). */
  runId?: number;
}

export interface RunAgentCanvasToolInput {
  tenantId: number;
  sessionId: string;
  /** The person (or key owner) behind the call; null for a machine key, which holds no board role. */
  userId: string | null;
  /** Manifest key (`canvas.objects.add`) or function name (`canvas_objects_add`). */
  tool: string;
  args: unknown;
  /** Present for an agent's call: gated by the stored manifest's grants. Absent: a person/MCP client, gated by their board role alone. */
  agent?: AgentCanvasToolCaller;
  /** The agent the SERVER knows is calling (the tool context of a cloud run or an agent's chat reply). Never read from a request. */
  actingAgentRef?: string;
  /** What a person approved for exactly this call. Set only by the approval's own handler. */
  approved?: CanvasTouch;
}

export type AgentCanvasToolRefusalCodeOrAccess =
  | CanvasAgentToolRefusalCode | 'not_found' | 'conflict' | 'rejected_by_gate' | 'unsupported'
  /** The session's assignment: none where one is required, one that does not allow this, or one that asks a person first. */
  | 'not_assigned' | 'access_denied' | 'awaiting_approval'
  /** The session-agent run the call names is not the caller's, or is over. */
  | 'run_not_active'
  /** The run holds as many steps as it keeps, so a change could not be recorded. */
  | 'run_full'
  /** An approved change would have taken structure from a room, so none of it was saved. */
  | 'room_kept';

export type AgentCanvasToolRunResult =
  | { status: 'ok'; revision: number; written: boolean; result: Record<string, unknown>; /** The objects an assigned agent's call changed. */ changedIds?: string[] }
  | { status: 'refused'; code: AgentCanvasToolRefusalCodeOrAccess; reason: string; /** The request a person answers, for `awaiting_approval`. */ approvalId?: string };

/** What the use case reads beyond the board: who may open it, and what is stored about the agent. Real implementations by default. */
export interface AgentCanvasToolDeps extends CanvasAuthorityDeps {
  /** Whether `userId` holds at least `minimum` on the board in this tenant. */
  hasBoardRole(userId: string, minimum: SessionRole): Promise<boolean>;
  /** The organisation the session's stored app manifest declares, or null. */
  loadOrg(): Promise<WorkforceOrg | null>;
  /** Raise the approval an `ask` needs (or return the one already waiting for the same call). */
  requestEdit?(ask: CanvasEditAsk): Promise<{ approvalId: string } | { error: string }>;
}

/** The real deps: the board role from the session, the org from the session's manifest (the one `sessionManifestSourceFor`, shared with the schedule routes and the container run host). */
export function agentCanvasToolDeps(db: Db, env: Env, input: RunAgentCanvasToolInput, manifests: ManifestSource): AgentCanvasToolDeps {
  return {
    hasBoardRole: async (userId, minimum) => (await requireSessionRole(db, input.sessionId, input.tenantId, userId, minimum, env)) !== null,
    loadOrg: () => sessionWorkforceOrgOf(
      env,
      manifests,
      input.tenantId,
      input.sessionId,
    ),
    findAssignments: (refs) => findSessionAgents(db, env, input, refs),
    requestEdit: (ask) => requestCanvasEdit(db, env, ask),
  };
}

/** What the write's decision came to: a tool result, or the reason an assigned agent's call was not applied. */
type CallOutcome = { kind: 'result'; result: Record<string, unknown>; changedIds?: string[] } | Extract<AssignedAgentOutcome, { kind: 'ask' | 'denied' }>;

export async function runAgentCanvasTool(
  db: Db,
  env: Env,
  input: RunAgentCanvasToolInput,
  deps: AgentCanvasToolDeps = agentCanvasToolDeps(db, env, input, sessionManifestSourceFor(db, env)),
): Promise<AgentCanvasToolRunResult> {
  const spec = canvasAgentToolOf(input.tool);
  if (!spec || !isCanvasAgentToolKey(spec.key)) return { status: 'refused', code: 'not_canvas_tool', reason: `\`${input.tool}\` is not a canvas tool.` };

  const tool = spec.key;

  // 1. The board: one answer for "no such board" and "not yours", so an id cannot be probed.
  const assignments = await assignmentsOfCaller(input, deps);
  const personId = responsiblePerson(input, assignments);
  const boardRefusal: AgentCanvasToolRunResult = { status: 'refused', code: 'not_found', reason: 'That canvas board is not available to you in this workspace.' };
  if (!personId || !(await deps.hasBoardRole(personId, spec.mutates ? 'editor' : 'viewer'))) return boardRefusal;

  // 2 + 3. The agent's assignment, grant and autonomy, all from storage.
  const authority = await authorityOf(input, { tool, personId, assignments }, deps);
  if (authority.kind === 'refused') return { status: 'refused', code: authority.code, reason: authority.reason };
  const { author, actor, removalWaits, assigned } = authority;

  const outcome = await rewriteBoardGraph<CallOutcome>(db, env, {
    sessionId: input.sessionId,
    tenantId: input.tenantId,
    actor,
    eventType: 'canvas.agent_tool',
    operation: `agentCanvasTool:${tool}`,
    // A person approved the whole change: part of it is not what they approved.
    allOrNothing: !!input.approved,
    edit: (graph, held) => {
      const written = (applied: { graph: typeof graph; result: Record<string, unknown>; changedIds?: string[] }) => ({
        // A System keeps its name when the call deletes the object that carried it. Not the agent's change, so its access is not asked.
        graph: { ...applied.graph, objects: objectsKeepingSystemNames(graph, applied.graph.objects, held) },
        eventPayload: { tool, authoredBy: author, ...(applied.result.pending === true ? { pending: 'removal' } : {}) },
        result: { kind: 'result' as const, result: applied.result, changedIds: applied.changedIds },
      });
      // An assigned agent: the check and the change are one synchronous decision on the graph this write replaces.
      if (assigned) {
        const decided = applyAsAssignedAgent(graph, { tool, args: input.args, author, access: assigned.access, removalWaits, approved: input.approved });
        if (decided.kind === 'applied') return written({ graph: { objects: decided.graph.objects, connections: decided.graph.connections }, result: decided.result, changedIds: decided.changedIds });
        return { unchanged: decided.kind === 'unchanged' ? { kind: 'result', result: decided.result } : decided };
      }
      const applied = applyCanvasBoardTool(graph, tool, input.args, author, { deleteNeedsApproval: removalWaits });
      if ('unchanged' in applied) return { unchanged: { kind: 'result', result: applied.result } };
      return written({ graph: { objects: applied.graph.objects, connections: applied.graph.connections }, result: applied.result });
    },
  });

  if (outcome.status === 'missing') return boardRefusal;
  if (outcome.status === 'conflict') return { status: 'refused', code: 'conflict', reason: 'The board changed while this call ran. Nothing changed; read the board and try again.' };
  if (outcome.status === 'refused') return { status: 'refused', code: 'room_kept', reason: 'This change would remove levels, layers or links from a room, which an agent may not do. Nothing was saved. Reject the request; a person can change the structure in the office designer.' };

  const call = outcome.result;
  if (call.kind === 'denied') return { status: 'refused', code: 'access_denied', reason: call.reason };
  if (call.kind === 'ask') {
    // Only an assigned agent is ever asked about.
    const raised = await deps.requestEdit?.({
      tenantId: input.tenantId, sessionId: input.sessionId, personId, agentRef: assigned!.ref, agentName: assigned!.name,
      tool, args: input.args, needs: call.needs, runId: input.agent?.runId ?? null,
    }) ?? { error: 'no approval could be raised' };
    return 'error' in raised
      ? { status: 'refused', code: 'access_denied', reason: `This change needs a person's approval, and it could not be requested: ${raised.error}. Nothing changed.` }
      : { status: 'refused', code: 'awaiting_approval', approvalId: raised.approvalId, reason: 'A person must approve this change first. They have been asked; it is applied when they approve. Nothing changed yet, so do not repeat the call.' };
  }
  // A room that kept its stored design is said to the agent, and is not among the changed objects: that change was not made.
  const refused = outcome.status === 'written' ? outcome.refused ?? [] : [];
  const kept = new Set(refused.map((room) => room.objectId));
  return {
    status: 'ok', revision: outcome.revision, written: outcome.status === 'written',
    result: refused.length ? { ...call.result, rejected: refused } : call.result,
    ...(call.changedIds ? { changedIds: call.changedIds.filter((id) => !kept.has(id)) } : {}),
  };
}
