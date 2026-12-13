/**
 * The run loop's agent tools (PRD 31 §W1 item 8, §4.7 `runtime.*`) — ONE definition of
 * each tool, served by TWO executors behind the same name:
 * - the CONTAINER executor runs server-side (`api`: the built-in tool catalog), over the
 *   preview ingress, the run sandbox and Browser Rendering;
 * - the BROWSER executor runs client-side in the tab that holds the browser run
 *   (`frontend`: the browser agent loop), because a browser run lives in the user's tab.
 * Which executor answers is decided by where the app runs (the run-target registry),
 * never by the tool name. A server-side caller that reaches a browser-only run gets
 * {@link BROWSER_RUN_NOT_ATTACHED} — a clear answer, never a hang.
 */
import { CANVAS_VIEWPORTS } from './viewport.js';
import { AGENT_TEAM_TOOL_BY_SURFACE } from './agentTeamTool.js';

export const RUNTIME_TOOL_IDS = [
  'runtime.preview_status',
  'runtime.preview_url',
  'runtime.preview_logs',
  'runtime.preview_restart',
  'runtime.preview_screenshot',
  'runtime.run_verify',
  'runtime.workforce_launch',
  'runtime.workforce_status',
  'runtime.workforce_assign',
  'runtime.workforce_stop',
] as const;

/**
 * The workforce tools: `/launch` for an agent. A manifest's agents (`agents`, `capabilities.workforce`) run as a
 * workforce INSIDE the browser run — in the user's tab, through the app's own model relay and environment tool port —
 * and the tab shows them in the Agent World. A person decides every approval there; no tool can.
 */
export const WORKFORCE_TOOL_IDS = [
  'runtime.workforce_launch',
  'runtime.workforce_status',
  'runtime.workforce_assign',
  'runtime.workforce_stop',
] as const satisfies readonly RuntimeToolId[];

/** The `code` a workforce tool answers with when the running app declares no agents. */
export const WORKFORCE_NOT_DECLARED = 'workforce_not_declared';
/** The `code` when the app declares agents but no `ai` resource reaches a model. */
export const WORKFORCE_NO_MODEL = 'workforce_no_model';
/** The `code` a status, assign or stop answers with before `workforce_launch`. */
export const WORKFORCE_NOT_LAUNCHED = 'workforce_not_launched';

/** Bounds on the text a workforce tool takes. */
export const WORKFORCE_TASK_MAX_LENGTH = 8_000;
export const WORKFORCE_AGENT_ID_MAX_LENGTH = 64;

export type RuntimeToolId = typeof RUNTIME_TOOL_IDS[number];

export interface RuntimeToolSpec {
  tool: RuntimeToolId;
  mutates: boolean;
  description: string;
  parameters: Record<string, unknown>;
}

/** The `code` a runtime tool answers with when the run is in a browser tab this caller cannot reach. */
export const BROWSER_RUN_NOT_ATTACHED = 'browser_run_not_attached';

/** Tail length `preview_logs` returns when the caller names none, and the most it returns. */
export const RUNTIME_LOG_LINES = { default: 80, max: 400 } as const;

const S = { type: 'string' } as const;
const N = { type: 'number' } as const;
const target = {
  projectId: { ...N, description: 'The project whose app is running.' },
  executionId: { ...N, description: 'The run holding a container preview, when there is one.' },
};
const service = { ...S, description: 'The service to act on (e.g. "web", "api"). Default: the first one that serves pages.' };
const obj = (properties: Record<string, unknown>, required: string[]) => ({ type: 'object', properties, required });
const projectOnly = { projectId: target.projectId };

export const RUNTIME_TOOLS: readonly RuntimeToolSpec[] = [
  {
    tool: 'runtime.preview_status',
    mutates: false,
    description:
      "Where the app is running (the user's browser or a cloud container), why the other target "
      + 'did not run it, and each service\'s state (starting, live, failed, stopped) with its last error.',
    parameters: obj(target, ['projectId']),
  },
  {
    tool: 'runtime.preview_url',
    mutates: false,
    description: 'The URL a browser loads to see one service of the running app.',
    parameters: obj({ ...target, serviceId: service }, ['projectId']),
  },
  {
    tool: 'runtime.preview_logs',
    mutates: false,
    description: "The tail of a service's dev-server output — read it after an edit to see a compile error or a crash.",
    parameters: obj({ ...target, serviceId: service, lines: { ...N, description: `Lines to return (default ${RUNTIME_LOG_LINES.default}, at most ${RUNTIME_LOG_LINES.max}).` } }, ['projectId']),
  },
  {
    tool: 'runtime.preview_restart',
    mutates: true,
    description: 'Restart one service of the running app (the others keep running) — after a change a hot reload cannot apply.',
    parameters: obj({ ...target, serviceId: service }, ['projectId']),
  },
  {
    tool: 'runtime.preview_screenshot',
    mutates: false,
    description: 'Capture what a service of the running app shows right now, as an image — confirm an edit landed as intended.',
    parameters: obj({ ...target, serviceId: service, viewport: { ...S, enum: [...CANVAS_VIEWPORTS], description: 'Default desktop.' } }, ['projectId']),
  },
  {
    tool: 'runtime.run_verify',
    // It runs commands in the app's environment: gated, confirmed and audited like a write.
    mutates: true,
    description:
      "Run the app's declared verify commands (type-check, tests) where the app runs, and report each command's exit code "
      + 'and output tail. `command` runs one command instead of the declared ones.',
    parameters: obj({ ...target, command: { ...S, description: 'One command to run instead of the declared verify commands.' } }, ['projectId']),
  },
  {
    tool: 'runtime.workforce_launch',
    // It provisions agents that spend the app's model budget once given work: gated like a write.
    mutates: true,
    description:
      "Launch the agents the running app's manifest declares (builderforce.json `agents`, `capabilities.workforce`) as a "
      + "workforce in the user's browser run, and open the Agent World there. Idempotent: a launched workforce is "
      + 'reported, not launched twice. `start: true` also hands the executive the objectives. Autonomy is the '
      + "manifest's (supervised by default): every external action waits for a person in the Agent World. "
      + "A person must first review and accept the grants (Accept and activate in the Agent World, or on an agent's desk "
      + 'in the 3D room): nothing runs until then, so tell the user. When the app declares no agents, add the team with '
      + `this surface's agent-team tool (${AGENT_TEAM_TOOL_BY_SURFACE}), restart `
      + "the app's run, then launch.",
    parameters: obj({ ...projectOnly, start: { type: 'boolean', description: "Kick the workforce off on its objectives. Default false: it waits for work." } }, ['projectId']),
  },
  {
    tool: 'runtime.workforce_status',
    mutates: false,
    description:
      "The launched workforce's state: each agent's status and task, the approvals waiting for a person, recent "
      + 'assignments and messages between agents, knowledge and simulated-action counts, and the spend against its daily cap. '
      + "`grants` is the grant review's decision: while it is pending a person must accept the grants before anything runs.",
    parameters: obj(projectOnly, ['projectId']),
  },
  {
    tool: 'runtime.workforce_assign',
    mutates: true,
    description: 'Give one agent of the launched workforce a task (it runs under its declared tools, budget and autonomy).',
    parameters: obj({
      ...projectOnly,
      agentId: { ...S, maxLength: WORKFORCE_AGENT_ID_MAX_LENGTH, description: 'The agent id: its key under `agents` in builderforce.json.' },
      task: { ...S, maxLength: WORKFORCE_TASK_MAX_LENGTH, description: 'What the agent should do.' },
    }, ['projectId', 'agentId', 'task']),
  },
  {
    tool: 'runtime.workforce_stop',
    mutates: true,
    description: 'Stop the launched workforce: cancel its running and queued work and decline what waits for approval.',
    parameters: obj(projectOnly, ['projectId']),
  },
];

/** The function-call name a model sees for a tool (dots are not allowed there). */
export function runtimeToolFunctionName(tool: RuntimeToolId): string {
  return tool.replace('.', '_');
}

/** The tool a function-call name stands for, or undefined. */
export function runtimeToolOfFunctionName(name: string): RuntimeToolId | undefined {
  return RUNTIME_TOOL_IDS.find((tool) => runtimeToolFunctionName(tool) === name);
}

/** Output kept per verify command, from the end (the failure is at the bottom). */
export const VERIFY_OUTPUT_TAIL_CHARS = 4000;
