/**
 * THE BRIEF a session-agent run hands its runtime: who the agent is, what it was asked to do, which canvas tools it can use, and
 * what "done" means. Pure.
 *
 * The tool list follows the saved access so the agent is not offered a tool every call of which would be refused. It is an
 * offer, not the permission: each call is still decided by the API (`runAgentCanvasTool`).
 */
import {
  CANVAS_AGENT_TOOLS,
  canvasAgentToolBrief,
  canvasAgentToolFunctionName,
  grantedCanvasAgentTools,
  type CanvasAgentToolKey,
} from '@builderforce/creation-canvas-contract';
import { MUTATING_CANVAS_TOOL_KEYS, type AcceptanceCriterion, type SessionAgentAccess } from '../sessionAgentAccess';
import type { RunInput } from './sessionAgentRunModel';

/** `POST` here for every canvas call, with `agent` exactly as the brief gives it. */
export const CANVAS_TOOL_ROUTE = '/api/workforce/canvas-tool';

export interface SessionAgentBrief {
  runId: number;
  sessionId: string;
  projectId: number | null;
  agent: { ref: string; kind: string; name: string };
  /** The model the assignment asks for; null: the workspace's own choice. */
  model: string | null;
  instructions: string;
  tools: CanvasAgentToolKey[];
  access: Omit<SessionAgentAccess, 'acceptance'>;
  acceptance: AcceptanceCriterion[];
  canvasTool: { path: string; agent: { id: string; name: string; runId: number } };
  /** The agent's opening turn, ready to send. */
  prompt: string;
}

/** Tools that put a NEW object on the board: only the default access decides those. */
const CREATING_TOOLS: ReadonlySet<CanvasAgentToolKey> = new Set(['canvas.objects.add', 'canvas.room.create']);
const edits = (level: string): boolean => level === 'edit' || level === 'ask';

/** The canvas tools this access leaves any use for, narrowed to `granted` when the agent's manifest grants a list. */
export function toolsWithin(access: SessionAgentAccess, granted?: readonly string[]): CanvasAgentToolKey[] {
  const addsObjects = edits(access.default);
  const editsSomething = addsObjects || Object.values(access.objects).some(edits);
  const offered = granted ? new Set<string>(grantedCanvasAgentTools(granted).map((tool) => tool.key)) : null;
  return CANVAS_AGENT_TOOLS.map((tool) => tool.key).filter((key) => {
    if (offered && !offered.has(key)) return false;
    if (!MUTATING_CANVAS_TOOL_KEYS.includes(key)) return true;
    return CREATING_TOOLS.has(key) ? addsObjects : editsSomething;
  });
}

const DEFAULT_MEANS: Readonly<Record<SessionAgentAccess['default'], string>> = {
  none: 'You cannot see any other object.',
  read: 'You may read every other object and must not change it.',
  edit: 'You may read and change every other object, and add new ones.',
  ask: 'You may read every other object. Changing one, or adding one, waits for a person to approve it.',
};

function accessLines(access: SessionAgentAccess): string[] {
  const at = (level: string) => Object.entries(access.objects).filter(([, value]) => value === level).map(([id]) => id);
  const named = ([['edit', 'You may change'], ['ask', 'You may read, and ask a person before changing'], ['read', 'You may only read']] as const)
    .flatMap(([level, means]) => (at(level).length > 0 ? [`${means}: ${at(level).join(', ')}.`] : []));
  // Told that something is withheld, never what: an id it may not read is not in its instructions either.
  const withheld = access.default !== 'none' && at('none').length > 0 ? ['Some objects are hidden from you: you are not shown them and cannot name them.'] : [];
  return [...named, DEFAULT_MEANS[access.default], ...withheld, ...(access.askFirst.length > 0 ? [`These always wait for a person: ${access.askFirst.map(canvasAgentToolFunctionName).join(', ')}.`] : [])];
}

function promptOf(instructions: string, access: SessionAgentAccess, tools: readonly CanvasAgentToolKey[]): string {
  return [
    instructions,
    `What you may touch in this session:\n${accessLines(access).join('\n')}`,
    canvasAgentToolBrief(tools),
    ...(access.acceptance.length > 0 ? [`The work is done when:\n${access.acceptance.map((criterion, index) => `${index + 1}. ${criterion.text}`).join('\n')}`] : []),
    'A refused call changed nothing: say what you would have changed and carry on. A call that waits for a person is not done yet: do not repeat it. Report only what you did.',
  ].filter(Boolean).join('\n\n');
}

export function briefOf(runId: number, run: RunInput, tools: CanvasAgentToolKey[]): SessionAgentBrief {
  const name = run.agentName ?? run.agentRef;
  const { acceptance, ...access } = run.access;
  return {
    runId, sessionId: run.sessionId, projectId: run.projectId,
    agent: { ref: run.agentRef, kind: run.agentKind, name },
    model: run.model, instructions: run.instructions, tools, access, acceptance,
    canvasTool: { path: CANVAS_TOOL_ROUTE, agent: { id: run.agentRef, name, runId } },
    prompt: promptOf(run.instructions, run.access, tools),
  };
}
