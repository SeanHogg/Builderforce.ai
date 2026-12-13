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
 *  3. Autonomy: a removal by an agent whose workforce needs a person (autonomy other than `autonomous`, or the tool listed in
 *     `approvals`) is recorded on the object as pending and not applied.
 */
import type { Db } from '../../infrastructure/database/connection';
import type { Env } from '../../env';
import {
  canvasAgentToolOf,
  decideCanvasAgentToolCall,
  applyCanvasBoardTool,
  type CanvasAgentToolRefusalCode,
} from '@builderforce/creation-canvas-contract';
import type { WorkforceOrg } from '@builderforce/agent-workforce/org';
import { manifestAgentRef } from '@builderforce/agent-workforce/manifest-agent-ref';
import { sessionManifestSourceFor, type ManifestSource } from '../workspace/manifestSource';
import { sessionWorkforceOrgOf } from './sessionWorkforceOrg';
import { requireSessionRole, type SessionRole } from '../creation/sessionAccess';
import { rewriteBoardGraph } from './rewriteBoardGraph';

/** The agent a call is attributed to: its id as the manifest declares it. Its grants are read from the manifest, not sent. */
export interface AgentCanvasToolCaller {
  id: string;
  name?: string;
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
}

export type AgentCanvasToolRefusalCodeOrAccess = CanvasAgentToolRefusalCode | 'not_found' | 'conflict' | 'rejected_by_gate' | 'unsupported';

export type AgentCanvasToolRunResult =
  | { status: 'ok'; revision: number; written: boolean; result: Record<string, unknown> }
  | { status: 'refused'; code: AgentCanvasToolRefusalCodeOrAccess; reason: string };

/** What the use case reads beyond the board: who may open it, and what the stored manifest declares. Real implementations by default. */
export interface AgentCanvasToolDeps {
  /** Whether `userId` holds at least `minimum` on the board in this tenant. */
  hasBoardRole(userId: string, minimum: SessionRole): Promise<boolean>;
  /** The organisation the session's stored app manifest declares, or null. */
  loadOrg(): Promise<WorkforceOrg | null>;
}

/** Whether this workforce puts a person between an agent and a removal. */
export function removalNeedsPerson(org: Pick<WorkforceOrg, 'autonomy' | 'approvals'>): boolean {
  return org.autonomy !== 'autonomous' || org.approvals.includes('canvas.objects.delete');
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
  };
}

export async function runAgentCanvasTool(
  db: Db,
  env: Env,
  input: RunAgentCanvasToolInput,
  deps: AgentCanvasToolDeps = agentCanvasToolDeps(db, env, input, sessionManifestSourceFor(db, env)),
): Promise<AgentCanvasToolRunResult> {
  const spec = canvasAgentToolOf(input.tool);
  if (!spec) return { status: 'refused', code: 'not_canvas_tool', reason: `\`${input.tool}\` is not a canvas tool.` };

  // 1. The board: one answer for "no such board" and "not yours", so an id cannot be probed.
  const boardRefusal: AgentCanvasToolRunResult = { status: 'refused', code: 'not_found', reason: 'That canvas board is not available to you in this workspace.' };
  if (!input.userId || !(await deps.hasBoardRole(input.userId, spec.mutates ? 'editor' : 'viewer'))) return boardRefusal;

  // 2 + 3. The agent's grant and autonomy come from the stored manifest.
  let removalWaits = false;
  let author = { ref: input.userId, name: input.userId };
  if (input.agent) {
    const org = await deps.loadOrg();
    const declared = org?.agents.find((agent) => agent.id === input.agent!.id);
    if (!org || !declared) {
      return { status: 'refused', code: 'not_granted', reason: `Agent "${input.agent.id}" is not declared in this app's manifest, so it holds no canvas tools here. Nothing changed.` };
    }
    const decision = decideCanvasAgentToolCall({ id: declared.id, tools: declared.tools }, input.tool, true);
    if (!decision.allowed) return { status: 'refused', code: decision.code, reason: decision.reason };
    removalWaits = removalNeedsPerson(org);
    author = { ref: manifestAgentRef(declared.id), name: input.agent.name || declared.id };
  }

  const outcome = await rewriteBoardGraph<Record<string, unknown>>(db, env, {
    sessionId: input.sessionId,
    tenantId: input.tenantId,
    // An agent's call is attributed to the agent (no person made the write); a person's / MCP client's call to that person.
    actor: input.agent ? { type: 'agent', ref: author.ref, userId: null } : { type: 'user', ref: input.userId, userId: input.userId },
    eventType: 'canvas.agent_tool',
    operation: `agentCanvasTool:${spec.key}`,
    edit: (graph) => {
      const applied = applyCanvasBoardTool(graph, spec.key, input.args, author, { deleteNeedsApproval: removalWaits });
      if ('unchanged' in applied) return { unchanged: applied.result };
      return {
        graph: { objects: applied.graph.objects, connections: applied.graph.connections },
        eventPayload: { tool: spec.key, authoredBy: author, ...(applied.result.pending === true ? { pending: 'removal' } : {}) },
        result: applied.result,
      };
    },
  });

  switch (outcome.status) {
    case 'missing': return boardRefusal;
    case 'conflict': return { status: 'refused', code: 'conflict', reason: 'The board changed while this call ran. Nothing changed; read the board and try again.' };
    case 'unchanged': return { status: 'ok', revision: outcome.revision, written: false, result: outcome.result };
    case 'written': return { status: 'ok', revision: outcome.revision, written: true, result: outcome.result };
  }
}
