/**
 * ON WHOSE AUTHORITY one canvas tool call runs: the person whose board role it uses, who the change is attributed to, and — for
 * an agent — what limits it. Decided before the board is opened; `runAgentCanvasTool` is the only caller.
 *
 * An agent is limited by what was SAVED about it, never by what the call says:
 *   1. its session assignment (`agent_assignments`, scope `canvas`): the access applied to every object it reads or edits. A
 *      stored access that cannot be read grants nothing;
 *   2. for an agent the app's manifest declares: the canvas tools the manifest grants it, and the workforce's autonomy. An
 *      assignment narrows a manifest agent, it does not replace the grant.
 * With no assignment a manifest agent and a person's own assistant act as they always have. A built-in executive has no other
 * grant, so it acts in a session only through an assignment; neither does a call made inside a session-agent run.
 */
import { decideCanvasAgentToolCall, type CanvasBoardToolAuthor } from '@builderforce/creation-canvas-contract';
import type { WorkforceOrg } from '@builderforce/agent-workforce/org';
import { manifestAgentIdOf, manifestAgentRef } from '@builderforce/agent-workforce/manifest-agent-ref';
import type { AgentAssignment } from '../../agent/agentAssignmentModel';
import type { BoardRewriteActor } from '../rewriteBoardGraph';
import { parseSessionAgentAccess, type SessionAgentAccess } from './sessionAgentAccess';
import { agentRefsOf, isSeatAgentRef, manifestIdOfCaller } from './sessionAgentIdentity';

export interface CanvasCallerInput {
  /** The person (or key owner) behind the call; for a cloud run with no person, the agent's own ref or null. */
  userId: string | null;
  /** An agent NAMED by the call (the workforce's HTTP route). `runId`: the session-agent run it works in. */
  agent?: { id: string; name?: string; runId?: number };
  /** The agent the SERVER knows is acting (a cloud run, an agent's chat reply). Never taken from a request body. */
  actingAgentRef?: string;
  /** Present when a person approved exactly this call. */
  approved?: object;
}

export interface CanvasAuthorityDeps {
  loadOrg(): Promise<WorkforceOrg | null>;
  /** The session's assignments any of `refs` names, read fresh. The production deps always supply it. */
  findAssignments?(refs: readonly string[]): Promise<AgentAssignment[]>;
}

/** An agent acting under a saved assignment. */
export interface AssignedCaller {
  ref: string;
  name: string;
  access: SessionAgentAccess;
}

export type CanvasCallAuthority =
  | { kind: 'refused'; code: 'not_assigned' | 'run_not_active' | 'access_denied' | 'not_granted' | 'not_canvas_tool' | 'grants_pending' | 'unavailable' | 'invalid_arguments'; reason: string }
  | { kind: 'granted'; author: CanvasBoardToolAuthor; actor: BoardRewriteActor; removalWaits: boolean; assigned?: AssignedCaller };

/** Whether this workforce puts a person between an agent and a removal. */
export function removalNeedsPerson(org: Pick<WorkforceOrg, 'autonomy' | 'approvals'>): boolean {
  return org.autonomy !== 'autonomous' || org.approvals.includes('canvas.objects.delete');
}

const callerRef = (input: CanvasCallerInput): string | undefined => input.agent?.id ?? input.actingAgentRef;

/** The rows the caller's agent may be acting under. None for a call no agent makes. */
export async function assignmentsOfCaller(input: CanvasCallerInput, deps: CanvasAuthorityDeps): Promise<AgentAssignment[]> {
  const ref = callerRef(input);
  return ref ? await deps.findAssignments?.(agentRefsOf(ref)) ?? [] : [];
}

/**
 * The person whose board role the call uses. A cloud run has none of its own: it works under whoever last saved the assignment,
 * so it loses the board the moment that person does.
 */
export function responsiblePerson(input: CanvasCallerInput, assignments: readonly AgentAssignment[]): string | null {
  if (input.userId && input.userId !== input.actingAgentRef) return input.userId;
  return assignments.length === 1 ? assignments[0]!.addedBy : null;
}

type Refusal = Extract<CanvasCallAuthority, { kind: 'refused' }>;
const refuse = (code: Refusal['code'], reason: string): Refusal => ({ kind: 'refused', code, reason });

/** The assignment a call works under, with its access as saved; `unassigned` when it needs none. */
type Standing = { kind: 'assigned'; assignment: AgentAssignment; access: SessionAgentAccess } | { kind: 'unassigned' };

/** Rule 1: what was saved about the caller in this session, or why that stops the call. */
function standingOf(input: CanvasCallerInput, assignments: readonly AgentAssignment[]): Standing | Refusal {
  if (assignments.length > 1) return refuse('access_denied', 'More than one agent in this session answers to that id, so what it may do is unclear. Nothing changed.');
  const [assignment] = assignments;
  if (!assignment) {
    const ref = callerRef(input);
    return ref && (isSeatAgentRef(ref) || input.agent?.runId !== undefined)
      ? refuse('not_assigned', `"${ref}" is not assigned to this session. Nothing changed; a person assigns it in the session's agents panel.`)
      : { kind: 'unassigned' };
  }
  const access = parseSessionAgentAccess(assignment.session?.access);
  if (!access) {
    return refuse('access_denied', 'What this agent may do in the session could not be read, so it may do nothing. A person saves its access again in the session\'s agents panel.');
  }
  // An agent the app does not declare works here only inside a run a person or a schedule started, which is where its calls are
  // recorded. (`runs/canvasToolInRun.ts` has checked a run that is named; an approved call is the approver's.)
  if (input.agent && input.agent.runId === undefined && !input.approved && manifestAgentIdOf(assignment.agentRef) === null) {
    return refuse('run_not_active', `"${assignment.agentRef}" works in this session only inside a run, and this call names none. Nothing changed.`);
  }
  return { kind: 'assigned', assignment, access };
}

/** An agent the app's manifest declares, and whether its workforce puts a person before its removals. */
interface DeclaredAgent { kind: 'declared'; id: string; removalWaits: boolean }

/** Rule 2: whether the app's manifest grants this agent the tool. */
async function manifestGrantOf(manifestId: string, tool: string, deps: CanvasAuthorityDeps): Promise<DeclaredAgent | Refusal> {
  const org = await deps.loadOrg();
  const declared = org?.agents.find((agent) => agent.id === manifestId);
  if (!org || !declared) {
    return refuse('not_granted', `Agent "${manifestId}" is not declared in this app's manifest, so it holds no canvas tools here. Nothing changed.`);
  }
  const decision = decideCanvasAgentToolCall({ id: declared.id, tools: declared.tools }, tool, true);
  if (!decision.allowed) return refuse(decision.code, decision.reason);
  return { kind: 'declared', id: declared.id, removalWaits: removalNeedsPerson(org) };
}

/** What limits this call, or why it may not run. `personId` already holds the board role the tool needs. */
export async function authorityOf(
  input: CanvasCallerInput,
  { tool, personId, assignments }: { tool: string; personId: string; assignments: readonly AgentAssignment[] },
  deps: CanvasAuthorityDeps,
): Promise<CanvasCallAuthority> {
  const standing = standingOf(input, assignments);
  if (standing.kind === 'refused') return standing;
  const assignment = standing.kind === 'assigned' ? standing.assignment : undefined;

  let author: CanvasBoardToolAuthor = { ref: personId, name: personId };
  let removalWaits = false;
  // A manifest agent: named by the call and not assigned under another kind, or assigned as one.
  const manifestId = assignment ? manifestAgentIdOf(assignment.agentRef) : input.agent ? manifestIdOfCaller(input.agent.id) : null;
  if (manifestId !== null) {
    const grant = await manifestGrantOf(manifestId, tool, deps);
    if (grant.kind === 'refused') return grant;
    removalWaits = grant.removalWaits;
    author = { ref: manifestAgentRef(grant.id), name: input.agent?.name || assignment?.name || grant.id };
  } else if (assignment) {
    // No manifest declares this agent, so no workforce has said its removals may skip a person.
    removalWaits = true;
    author = { ref: assignment.agentRef, name: assignment.name || input.agent?.name || assignment.agentRef };
  }

  const byAgent = Boolean(input.agent ?? assignment);
  return {
    kind: 'granted',
    author,
    // An agent's call is attributed to the agent (no person made the write); a person's / MCP client's call to that person.
    actor: byAgent ? { type: 'agent', ref: author.ref, userId: null } : { type: 'user', ref: personId, userId: personId },
    removalWaits,
    ...(standing.kind === 'assigned' ? { assigned: { ref: standing.assignment.agentRef, name: author.name, access: standing.access } } : {}),
  };
}
