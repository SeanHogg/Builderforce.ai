/**
 * The canvas host's bridge for a MANIFEST AGENT's canvas tools (Agent World convergence, phase E).
 *
 * An agent of the app's workforce granted `canvas.objects.add` (`agents.<id>.tools` in builderforce.json) calls
 * `canvas_objects_add`; this module gates the call through THE grant gate (`decideCanvasAgentToolCall`), checks its
 * arguments against the registered BrainAction's own JSON Schema, and runs that BrainAction — the very handler the
 * Brain runs, never a second implementation. A write lands on the board's proposal stage like a Brain turn's, goes to
 * the same review (non-destructive changes auto-apply), and the objects it adds carry `authoredBy` naming the agent
 * (`manifest:<id>`, the ref the board, the room and the chat share).
 *
 * Wiring: the canvas connects its host while it is open (`useAgentCanvasToolHost`, CreationCanvas); a workforce
 * launched in this tab reaches it through `workforceCanvasPort` (`tabWorkforces.ts` → agent-workforce's
 * `WorkforceCanvasPort`). No canvas connected ⇒ the call is refused as `unavailable`.
 */
import { useEffect, useRef, type Dispatch, type SetStateAction } from 'react';
import { z } from 'zod';
import type { BrainAction } from '@seanhogg/builderforce-brain-embedded';
import type { ToolSchema } from '@builderforce/agent-tools';
import { grantedCanvasToolSchemas } from '@builderforce/agent-workforce';
import {
  CANVAS_OBJECT_AUTHOR_FIELD,
  canvasAgentToolBrief,
  canvasAgentToolFunctionName,
  canvasAgentToolUnavailable,
  decideCanvasAgentToolCall,
  grantedCanvasAgentTools,
  type CanvasAgentToolRefusalCode,
} from '@builderforce/creation-canvas-contract';
import { canvasChangesCanAutoApply, type ProposedCanvasChange } from '@/domains/canvas/domain/canvasChange';
import { manifestAgentRef } from '@/lib/canvas/manifestAgents';
import { callAgentCanvasToolApi } from '@/lib/canvas/agentCanvasToolApi';
import type { AwaitingServer } from '@/lib/canvas/awaitingServer';
import { useBoardOnScreen } from '@/lib/canvas/BoardOnScreenContext';
import { canvasCallRoute, wasAssigned } from '@/lib/sessionAgents/sessionAssignments';

/** Who an agent's canvas call is attributed to. */
export interface AgentCanvasAuthor {
  kind: 'agent';
  /** `manifest:<id>`. */
  ref: string;
  name: string;
}

/** The canvas side of the bridge: runs one registered BrainAction on behalf of an agent. */
export interface AgentCanvasToolHost {
  run(action: string, args: unknown, author: AgentCanvasAuthor): Promise<unknown>;
}

/** The agent as the bridge reads it: its manifest id and its granted tool keys. */
export interface AgentCanvasAgent {
  id: string;
  tools: readonly string[];
  /** Display name for the attribution; defaults to the id. */
  name?: string;
}

export type AgentCanvasToolOutcome =
  | { ok: true; result: unknown }
  | { ok: false; code: CanvasAgentToolRefusalCode; reason: string };

/** The tool definitions (OpenAI-function shape) an agent's model is offered: its granted canvas tools whose action this canvas registers, each with the action's own schema. */
export function agentCanvasToolDefinitions(agent: Pick<AgentCanvasAgent, 'id' | 'tools'>, actions: readonly BrainAction[]): ToolSchema[] {
  const byName = new Map(actions.map((action) => [action.name, action]));
  return grantedCanvasAgentTools(agent.tools).flatMap((tool) => {
    const action = byName.get(tool.action);
    return action
      ? [{ type: 'function' as const, function: { name: canvasAgentToolFunctionName(tool.key), description: tool.description, parameters: action.parameters as ToolSchema['function']['parameters'] } }]
      : [];
  });
}

/** The persona line naming an agent's canvas tools ("" when none) — `canvasAgentToolBrief`, re-exported for the host. */
export const agentCanvasToolBrief = canvasAgentToolBrief;

const validators = new WeakMap<BrainAction, z.ZodType | null>();

/** Why `args` do not match `action`'s JSON Schema, or null when they do (or the schema is beyond the converter: the action's own checks still run). */
export function agentCanvasArgsProblem(action: BrainAction, args: unknown): string | null {
  let schema = validators.get(action);
  if (schema === undefined) {
    try {
      schema = z.fromJSONSchema(action.parameters as Parameters<typeof z.fromJSONSchema>[0]);
    } catch {
      // error-logging: a schema beyond the JSON-Schema converter skips this pre-check only; the action's own checks still run.
      schema = null;
    }
    validators.set(action, schema);
  }
  if (!schema) return null;
  const parsed = schema.safeParse(args ?? {});
  if (parsed.success) return null;
  return parsed.error.issues.slice(0, 5).map((issue) => `${issue.path.length ? issue.path.join('.') : '(arguments)'}: ${issue.message}`).join('; ');
}

/**
 * Execute one canvas tool call for `agent`. Gated ONLY by `decideCanvasAgentToolCall` (the tool must be a canvas tool, granted
 * to the agent, and the grants accepted); then, when `actions` is given, the arguments are checked against the registered
 * BrainAction's schema before the host runs it. A refusal is data, never a throw.
 */
export async function executeAgentCanvasTool(
  agent: AgentCanvasAgent,
  name: string,
  args: unknown,
  ctx: { grantsAccepted: boolean; host: AgentCanvasToolHost | null; actions?: readonly BrainAction[] },
): Promise<AgentCanvasToolOutcome> {
  const decision = decideCanvasAgentToolCall(agent, name, ctx.grantsAccepted);
  if (!decision.allowed) return { ok: false, code: decision.code, reason: decision.reason };
  const { tool } = decision;
  if (!ctx.host) return { ok: false, ...canvasAgentToolUnavailable(canvasAgentToolFunctionName(tool.key)) };
  if (ctx.actions) {
    const action = ctx.actions.find((entry) => entry.name === tool.action);
    if (!action) return { ok: false, ...canvasAgentToolUnavailable(canvasAgentToolFunctionName(tool.key)) };
    const problem = agentCanvasArgsProblem(action, args);
    if (problem) return { ok: false, code: 'invalid_arguments', reason: `\`${canvasAgentToolFunctionName(tool.key)}\` arguments do not match its schema: ${problem}. Nothing changed.` };
  }
  const author: AgentCanvasAuthor = { kind: 'agent', ref: manifestAgentRef(agent.id), name: agent.name || agent.id };
  try {
    return { ok: true, result: await ctx.host.run(tool.action, args ?? {}, author) };
  } catch (error) {
    return { ok: false, code: 'unavailable', reason: error instanceof Error ? error.message : String(error) };
  }
}

/** The proposal stage as the host uses it: snapshot what is staged, run, and take only what the agent's call staged. */
export interface AgentCanvasStage {
  list(): readonly ProposedCanvasChange[];
  take(ids: ReadonlySet<string>): ProposedCanvasChange[];
}

/**
 * The canvas's host: run the registered BrainAction through its own handler (`action.run`, as the Brain does), stamp the
 * objects the call added with `authoredBy`, and hand exactly that call's staged changes to `review`.
 */
export function createStageAgentCanvasToolHost(deps: {
  actions: () => readonly BrainAction[];
  stage: AgentCanvasStage;
  review: (changes: ProposedCanvasChange[], author: AgentCanvasAuthor) => void;
}): AgentCanvasToolHost {
  return {
    async run(actionName, args, author) {
      const action = deps.actions().find((entry) => entry.name === actionName);
      if (!action) return { error: `The canvas has no ${actionName} action.` };
      const before = new Set(deps.stage.list().map((change) => change.id));
      let result: unknown;
      try {
        result = await action.run(args);
      } finally {
        const staged = new Set(deps.stage.list().filter((change) => !before.has(change.id)).map((change) => change.id));
        if (staged.size) {
          const changes = deps.stage.take(staged).map((change) => attribute(change, author));
          deps.review(changes, author);
        }
      }
      return result;
    },
  };
}

function attribute(change: ProposedCanvasChange, author: AgentCanvasAuthor): ProposedCanvasChange {
  if (change.type !== 'object.add') return change;
  return { ...change, node: { ...change.node, data: { ...change.node.data, [CANVAS_OBJECT_AUTHOR_FIELD]: { ...author } } } };
}

// ── The connected canvas (one per tab: the board on screen) ─────────────────────────────────────────────

interface ConnectedCanvas {
  host: AgentCanvasToolHost;
  actions: () => readonly BrainAction[];
  /** The server session the board belongs to, or null for a draft on this device (nobody can be assigned there). */
  sessionId?: () => string | null;
  /** Why the server does not hold that session; null (or absent) when it does. Never a reason to treat it as a draft. */
  awaitingServer?: () => AwaitingServer | null;
}

/** What an agent's model reads when its call is turned away because nobody can check its saved access yet. */
const AWAITING_REASON: Record<AwaitingServer, string> = {
  opening: 'This session is still opening, so an agent cannot change its canvas yet. Nothing changed. Try again in a moment.',
  saving: 'This session is still being saved to the workspace, so an agent cannot change its canvas yet. Nothing changed. Try again in a moment.',
  refused: 'This session could not be saved to the workspace, so an agent cannot change its canvas. Nothing changed.',
  unreadable: 'This session was deleted or is no longer shared with this person, so an agent cannot change its canvas. Nothing changed.',
  unreachable: 'This session could not be loaded from the workspace, so an agent cannot change its canvas yet. Nothing changed. Try again in a moment.',
  unopened: 'This session could not be opened on this device, so an agent cannot change its canvas. Nothing changed.',
};

let connected: ConnectedCanvas | null = null;

/** Connect the open canvas as the agents' canvas. Returns the disconnect (a later connection is not undone by an earlier one's). */
export function connectAgentCanvasHost(canvas: ConnectedCanvas): () => void {
  connected = canvas;
  return () => {
    if (connected === canvas) connected = null;
  };
}

/** The canvas connected now, or null. */
export function connectedAgentCanvasHost(): ConnectedCanvas | null {
  return connected;
}

/**
 * The workforce's view of the canvas (agent-workforce `WorkforceCanvasPort`), resolved at call time.
 *
 * An agent ASSIGNED to the session always works through the API (`callAgentCanvasToolApi`), which applies its saved access; the
 * open board receives the change through its sync. For any other agent, this tab's open canvas runs the call in-process (the
 * Brain's own BrainActions). With no canvas open here, a call goes to the board through the API when `boardSessionId` names
 * one — so a workforce launched from the dashboard, or a headless run, still builds the board — and is answered
 * `unavailable` only when there is no board to name.
 *
 * A session the server does not hold (`awaitingServer`) has saved access nobody can read, so every call on it is answered
 * `unavailable`: running it in this tab would skip that access. Only a draft, which has none, goes to the tab unasked.
 */
export function workforceCanvasPort(grantsAccepted: () => boolean, boardSessionId?: () => string | null) {
  const sessionOf = (canvas: ConnectedCanvas | null) => (canvas?.sessionId ?? boardSessionId)?.() ?? null;
  return {
    schemas(agent: { id: string; tools: readonly string[] }): ToolSchema[] {
      const canvas = connected;
      const sessionId = sessionOf(canvas);
      if (canvas && !(sessionId && wasAssigned(sessionId, agent.id))) return agentCanvasToolDefinitions(agent, canvas.actions());
      // The call will go through the API: advertise the grants with the contract's argument schemas, so the model can call
      // them or be answered with why it cannot run.
      return grantedCanvasToolSchemas(agent) as ToolSchema[];
    },
    async call(agent: { id: string; tools: readonly string[] }, name: string, args: Record<string, unknown>): Promise<AgentCanvasToolOutcome> {
      const canvas = connected;
      const sessionId = sessionOf(canvas);
      const awaiting = sessionId ? canvas?.awaitingServer?.() : null;
      if (awaiting) {
        const decision = decideCanvasAgentToolCall(agent, name, grantsAccepted());
        return decision.allowed ? { ok: false, code: 'unavailable', reason: AWAITING_REASON[awaiting] } : { ok: false, code: decision.code, reason: decision.reason };
      }
      // The route was asked for THIS canvas: one that closed or was replaced meanwhile is not written to.
      if (sessionId && (!canvas || await canvasCallRoute(sessionId, agent.id) === 'session' || connected !== canvas)) {
        const decision = decideCanvasAgentToolCall(agent, name, grantsAccepted());
        if (!decision.allowed) return { ok: false, code: decision.code, reason: decision.reason };
        // The shared client already speaks the in-tab refusal vocabulary (the API's extra codes read as `unavailable`, reason intact).
        return callAgentCanvasToolApi({ sessionId, agent: { id: agent.id }, tool: decision.tool.key, args });
      }
      return executeAgentCanvasTool(agent, name, args, { grantsAccepted: grantsAccepted(), host: canvas?.host ?? null, ...(canvas ? { actions: canvas.actions() } : {}) });
    },
  };
}

/**
 * Connect the open board as the agents' canvas: an agent's write is staged on `stage`, attributed, and joins the board's
 * review — auto-applied when every pending change may apply on its own (`canvasChangesCanAutoApply`), so an agent's
 * removal waits for a person even when the Brain's Auto mode is on.
 */
export function useAgentCanvasToolHost(deps: {
  /** The server session, or null for a draft on this device, and only for that: it decides where an agent's write goes. */
  sessionId: string | null;
  /** Why the server does not hold that session (`ConnectedCanvas.awaitingServer`). */
  awaitingServer?: AwaitingServer | null;
  canvasActions: readonly BrainAction[];
  stage: AgentCanvasStage;
  proposedChanges: ProposedCanvasChange[];
  setProposedChanges: Dispatch<SetStateAction<ProposedCanvasChange[]>>;
  setAcceptedProposalIds: Dispatch<SetStateAction<Set<string>>>;
  setAutoApplyPending: Dispatch<SetStateAction<boolean>>;
}): void {
  // Refreshed after every commit, not during render: the host reads the board's actions and review state as they are when a call RUNS.
  const live = useRef(deps);
  useEffect(() => {
    live.current = deps;
  });
  const { stage } = deps;
  const own = useRef<ConnectedCanvas | null>(null);
  useEffect(() => {
    const host = createStageAgentCanvasToolHost({
      actions: () => live.current.canvasActions,
      stage,
      review: (changes) => {
        const next = [...live.current.proposedChanges, ...changes];
        live.current.proposedChanges = next;
        live.current.setProposedChanges(next);
        live.current.setAcceptedProposalIds((current) => new Set([...current, ...changes.map((change) => change.id)]));
        if (canvasChangesCanAutoApply(next)) live.current.setAutoApplyPending(true);
      },
    });
    const canvas: ConnectedCanvas = {
      host, actions: () => live.current.canvasActions, sessionId: () => live.current.sessionId, awaitingServer: () => live.current.awaitingServer ?? null,
    };
    // The connected board stays connected when its stage is replaced, also behind a page that covers it.
    if (own.current && connected === own.current) connected = canvas;
    own.current = canvas;
  }, [stage]);
  useEffect(() => () => { if (connected === own.current) connected = null; }, []);
  // Boards stay mounted behind the one on screen, so being mounted last says nothing. The board left on screen last stays connected
  // behind a page that covers it: its agents go on.
  const onScreen = useBoardOnScreen();
  useEffect(() => { if (onScreen && own.current) connectAgentCanvasHost(own.current); }, [onScreen, stage]);
}
