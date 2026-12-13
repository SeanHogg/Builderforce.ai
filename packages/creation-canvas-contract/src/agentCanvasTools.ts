/**
 * The canvas tools a MANIFEST AGENT may be granted (Agent World convergence, phase E).
 *
 * The Brain builds the canvas through ~120 in-process `canvas_*` BrainActions. An agent
 * of the app's workforce is offered a small, named subset of the SAME actions — never a
 * second implementation — behind a tool key it must be granted in `builderforce.json`
 * (`agents.<id>.tools`) and that a person accepts in the grant review. A key is the
 * manifest's own shape (dotted lowercase segments, no wildcards: core `TOOL_KEY_PATTERN`),
 * so a grant validates like every `env.*`/`bus.*`/`knowledge.*` key.
 *
 * Each key names exactly ONE canvas action, so a grant reads as one capability and the
 * function a model calls (`canvas_objects_add`) maps back to one handler. The action's
 * own JSON Schema is the argument contract: the host advertises it from the registered
 * BrainAction, and this module carries only what is true on every host — the key, the
 * action it runs, whether it writes, and what it is for.
 *
 * Consumers: the canvas host's bridge (`frontend/src/lib/canvas/agentCanvasTools.ts`), the
 * platform MCP server's `canvas.*` built-in tools (`api/src/application/llm/builtin/canvasBoardTools.ts`), the workforce's
 * HTTP canvas client (`@builderforce/agent-workforce`, `POST /api/workforce/canvas-tool`), and starter kits that pre-grant
 * canvas tools (`ide-templates` growth workforce).
 */
import type { CREATION_CANVAS_TOOLS } from './canvasTools.js';

/** Prefix of every canvas tool key. */
export const CANVAS_AGENT_TOOL_PREFIX = 'canvas.';

/** One grantable canvas tool. */
export interface CanvasAgentToolSpec {
  /** The manifest tool key an agent is granted (`agents.<id>.tools`). */
  key: string;
  /** The ONE canvas BrainAction it runs — the Brain's own handler. */
  action: (typeof CREATION_CANVAS_TOOLS)[number];
  /** Whether it changes the board. A write is staged as a proposal the board's review applies. */
  mutates: boolean;
  /** What the tool is for, as an agent (or an MCP client) reads it. */
  description: string;
}

export const CANVAS_AGENT_TOOLS = [
  {
    key: 'canvas.board.read',
    action: 'canvas_read_snapshot',
    mutates: false,
    description: 'Read the canvas board: every object with its id, kind, title and the fields it accepts, and the connections between them. Read it before adding, so you change what is there instead of duplicating it.',
  },
  {
    key: 'canvas.objects.read',
    action: 'canvas_read_object',
    mutates: false,
    description: 'Read one canvas object in full by its id or the title a person used for it.',
  },
  {
    key: 'canvas.objects.add',
    action: 'canvas_add_object',
    mutates: true,
    description: 'Add a fully authored object to the canvas board (a document, a board, a table, a pipeline, a chart …). It appears on the board and in the room, attributed to you.',
  },
  {
    key: 'canvas.objects.update',
    action: 'canvas_update_object',
    mutates: true,
    description: 'Change the authored fields of an object already on the canvas board. The change is recorded under your name.',
  },
  {
    key: 'canvas.objects.delete',
    action: 'canvas_delete_object',
    mutates: true,
    description: 'Remove an object and its connections from the canvas board. A person reviews a removal before it applies.',
  },
  {
    key: 'canvas.objects.arrange',
    action: 'canvas_arrange_objects',
    mutates: true,
    description: 'Lay out objects on the canvas board (grid, row, column, flow) so related work sits together.',
  },
  {
    key: 'canvas.objects.connect',
    action: 'canvas_connect_objects',
    mutates: true,
    description: 'Draw a labelled relationship between two objects on the canvas board.',
  },
  {
    key: 'canvas.objects.disconnect',
    action: 'canvas_delete_connection',
    mutates: true,
    description: 'Remove a relationship between two objects on the canvas board.',
  },
  {
    key: 'canvas.room.create',
    action: 'canvas_create_room',
    mutates: true,
    description: 'Lay out a room in the canvas 3D space (theater seating facing a screen) for a meeting, a review or a demo.',
  },
] as const satisfies readonly CanvasAgentToolSpec[];

export type CanvasAgentToolKey = (typeof CANVAS_AGENT_TOOLS)[number]['key'];

/** Every grantable canvas tool key, in catalog order. */
export const CANVAS_AGENT_TOOL_KEYS: readonly CanvasAgentToolKey[] = CANVAS_AGENT_TOOLS.map((tool) => tool.key);

const BY_KEY: ReadonlyMap<string, CanvasAgentToolSpec> = new Map(CANVAS_AGENT_TOOLS.map((tool) => [tool.key, tool]));

/** True when `key` is a grantable canvas tool key. */
export function isCanvasAgentToolKey(key: string): key is CanvasAgentToolKey {
  return BY_KEY.has(key);
}

/** The spec behind a key, or undefined. */
export function canvasAgentTool(key: string): CanvasAgentToolSpec | undefined {
  return BY_KEY.get(key);
}

/**
 * The function name a model calls for a key (`canvas.objects.add` → `canvas_objects_add`):
 * function names allow no dots. The same rule as the workforce's `toolName`.
 */
export function canvasAgentToolFunctionName(key: string): string {
  return key.replace(/\./g, '_');
}

const BY_FUNCTION_NAME: ReadonlyMap<string, CanvasAgentToolSpec> = new Map(
  CANVAS_AGENT_TOOLS.map((tool) => [canvasAgentToolFunctionName(tool.key), tool]),
);

/** The spec a key OR its function name stands for, or undefined. */
export function canvasAgentToolOf(name: string): CanvasAgentToolSpec | undefined {
  return BY_KEY.get(name) ?? BY_FUNCTION_NAME.get(name);
}

/** The canvas tools `tools` (an agent's manifest allowlist) grants, in catalog order. */
export function grantedCanvasAgentTools(tools: readonly string[] | undefined): CanvasAgentToolSpec[] {
  if (!tools?.length) return [];
  const granted = new Set(tools);
  return CANVAS_AGENT_TOOLS.filter((tool) => granted.has(tool.key));
}

/** Why a canvas tool call was refused — a stable code a host can branch on. */
export type CanvasAgentToolRefusalCode = 'not_canvas_tool' | 'not_granted' | 'grants_pending' | 'unavailable' | 'invalid_arguments';

/** The refusal a host gives when no canvas is open to run a canvas tool on (an MCP server with no canvas connected, a workforce outside the canvas). */
export function canvasAgentToolUnavailable(name: string): { code: 'unavailable'; reason: string } {
  return {
    code: 'unavailable',
    reason: `\`${name}\` needs an open canvas board, and none is connected. Nothing changed; tell the person to open the app's canvas and try again.`,
  };
}

/** The outcome of checking one call against an agent's grants. */
export type CanvasAgentToolDecision =
  | { allowed: true; tool: CanvasAgentToolSpec }
  | { allowed: false; code: CanvasAgentToolRefusalCode; reason: string };

/**
 * THE grant gate for one canvas tool call: `name` (a key or its function name) must be a
 * canvas tool, the agent's manifest `tools` must name its key, and the person must have
 * accepted the workforce's grants. The reason is written for the agent's model, so it can
 * tell the person what to change rather than improvise a limitation.
 */
export function decideCanvasAgentToolCall(
  agent: { id: string; tools: readonly string[] },
  name: string,
  grantsAccepted = true,
): CanvasAgentToolDecision {
  const tool = canvasAgentToolOf(name);
  if (!tool) {
    return {
      allowed: false,
      code: 'not_canvas_tool',
      reason: `\`${name}\` is not a canvas tool. Canvas tools: ${CANVAS_AGENT_TOOL_KEYS.join(', ')}.`,
    };
  }
  if (!agent.tools.includes(tool.key)) {
    return {
      allowed: false,
      code: 'not_granted',
      reason: `Agent "${agent.id}" is not granted \`${tool.key}\`. A person grants it by adding "${tool.key}" to agents.${agent.id}.tools in builderforce.json and accepting the grant review; until then, report what you would add instead of adding it.`,
    };
  }
  if (!grantsAccepted) {
    return {
      allowed: false,
      code: 'grants_pending',
      reason: `\`${tool.key}\` waits for a person to accept this workforce's grants. Nothing on the canvas changed.`,
    };
  }
  return { allowed: true, tool };
}

/** The persona line naming an agent's canvas tools, so each is on the menu from its first turn ("" when none). */
export function canvasAgentToolBrief(tools: readonly string[] | undefined): string {
  const granted = grantedCanvasAgentTools(tools);
  return granted.length
    ? `Canvas tools: ${granted.map((tool) => canvasAgentToolFunctionName(tool.key)).join(', ')}. What you add or change on the canvas is attributed to you, and a person reviews anything destructive.`
    : '';
}

/**
 * Who authored an object on the board — written to `data.authoredBy` by the agent bridge
 * when an agent's call adds it, so the board card and the room can name the agent. The
 * same shape the canvas timeline's `metadata.authoredBy` already carries.
 */
export interface CanvasObjectAuthor {
  kind: 'agent' | 'brain' | 'human';
  /** `manifest:<id>` for a manifest agent (the projection key the board, room and chat share). */
  ref: string;
  name: string;
}

/** The object data field that holds {@link CanvasObjectAuthor}. */
export const CANVAS_OBJECT_AUTHOR_FIELD = 'authoredBy';

