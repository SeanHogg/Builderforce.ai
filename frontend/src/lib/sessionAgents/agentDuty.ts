/** What a person is writing about an agent's work in a session, before and after it is saved. Pure. */
import { CANVAS_AGENT_TOOLS, type CanvasAgentToolKey } from '@builderforce/creation-canvas-contract';
import type { AcceptanceCriterion, SaveSessionAgent, SessionAgent, SessionAgentAccess } from '@/lib/sessionAgentsApi';
import type { SessionAgentOption } from './sessionAgentRoster';

export interface AgentDuty {
  instructions: string;
  /** Null: the workspace's default model. */
  model: string | null;
  access: SessionAgentAccess;
  acceptance: AcceptanceCriterion[];
}

/** A new assignment reads the board, and asks a person before each change: useful at once, and nothing changes unseen. */
const NEW_ACCESS: SessionAgentAccess = { objects: {}, default: 'ask', askFirst: [] };

/** The canvas tools that change the board: the ones a person may be asked about first. */
export const ASKABLE_TOOLS: readonly CanvasAgentToolKey[] = CANVAS_AGENT_TOOLS.filter((tool) => tool.mutates).map((tool) => tool.key);

/** A tool key as a catalog key: `canvas.objects.update` is a path there. */
export const toolLabelKey = (key: string): string => key.replace(/^canvas\./, '').replace(/\./g, '_');

export function dutyOf(stored: SessionAgent | undefined): AgentDuty {
  return {
    instructions: stored?.instructions ?? '',
    model: stored?.model ?? null,
    access: stored?.access ?? NEW_ACCESS,
    acceptance: stored?.acceptance ?? [],
  };
}

const sorted = (values: readonly string[]) => [...values].sort();

/** The same duty, whatever the order its access was written in. */
export function sameDuty(a: AgentDuty, b: AgentDuty): boolean {
  const comparable = ({ instructions, model, access, acceptance }: AgentDuty) => JSON.stringify([
    instructions, model, access.default, sorted(access.askFirst), sorted(Object.entries(access.objects).map(([id, level]) => `${id}=${level}`)),
    acceptance.map(({ id, text }) => [id, text]),
  ]);
  return comparable(a) === comparable(b);
}

/** What is sent: a "done when" line left empty is not one. */
export function dutyToSave(option: SessionAgentOption, duty: AgentDuty): SaveSessionAgent {
  return {
    agentKind: option.kind, agentRef: option.ref, name: option.name,
    instructions: duty.instructions.trim(), model: duty.model, access: duty.access,
    acceptance: duty.acceptance.map(({ id, text }) => ({ id, text: text.trim() })).filter(({ text }) => text),
  };
}

/** True when the agent can change nothing at all: it can only answer in words. */
export const isReadOnly = ({ access }: AgentDuty): boolean =>
  (access.default === 'none' || access.default === 'read') && !Object.values(access.objects).some((level) => level !== 'read');
