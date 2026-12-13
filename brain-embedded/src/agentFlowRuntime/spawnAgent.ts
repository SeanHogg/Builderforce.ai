/**
 * `spawn_agent` as ONE implementation: the argument checks, the refusals and the result shape every surface shares. The schema is the
 * shared catalog's (`spawnAgentTool`, `@builderforce/agent-tools`); what differs per host is only who a child runs AS (`resolve`) and how
 * it is started (`handOff`): the extension starts a run beside this one and answers at once, the web runs the child in the tab and
 * answers with its report.
 */
import { isMutatingTool, MISSING_ROLE_ERROR, requiredDelegationRole, trivialDelegationRefusal, type ModelRole } from '@builderforce/agent-tools';
import { BUILDERFORCE_FLOW_AGENT_ID } from '../agentFlow';
import type { LocalAgentOption } from '../localAgents';
import type { FlowHandOffPort } from './flowPorts';

/** `spawn_agent` starts a run that edits and runs commands: it is a mutation on EVERY host, so it asks like one (the shared catalog's verdict). */
export const SPAWN_AGENT_MUTATES: boolean = isMutatingTool('spawn_agent');

/** The brief a child is handed: the owner's `context` (the child sees none of its conversation), then the task. */
export const briefOf = (task: string, context: string | undefined): string => (context ? `${context}\n\n${task}` : task);

/** The agents a lead may name as `as_agent`, appended to the spawn tool's description (model-facing). Empty when none is ready. */
export function agentRosterNote(agents: readonly LocalAgentOption[]): string {
  const ready = agents.filter((agent) => agent.available && agent.id.toLowerCase() !== BUILDERFORCE_FLOW_AGENT_ID);
  if (!ready.length) return '';
  return `\n\nInstalled local agents you may pass as as_agent (the slice then runs on that agent, not a clone): ${ready.map((agent) => `${agent.id} (${agent.label})`).join(', ')}.`;
}

/** Who a child runs as, or the refusal the owner can act on. `as` is host-owned and rides to the hand-off untouched. */
export type SpawnWho = { ok: true; as: Readonly<Record<string, unknown>>; note?: string } | { ok: false; error: string };

export interface SpawnAgentPorts {
  /** WHO does this slice: an unresolvable name is refused rather than run anonymously. */
  resolve(asAgent: string, role: ModelRole): Promise<SpawnWho>;
  handOff: FlowHandOffPort;
}

const str = (value: unknown): string => (typeof value === 'string' ? value.trim() : '');

/** Run one `spawn_agent` call; the answer is the JSON the model reads as the tool result. */
export async function runSpawnAgent(args: Record<string, unknown>, ports: SpawnAgentPorts): Promise<string> {
  const task = str(args.task);
  const label = str(args.label) || task.slice(0, 60);
  if (!task) return JSON.stringify({ ok: false, error: 'task is required — the child sees none of your conversation' });
  // A brief that is only a few shell commands is not a delegation: the owner runs them.
  const trivial = trivialDelegationRefusal(task);
  if (trivial) return JSON.stringify({ ok: false, label, error: trivial });
  // No silent `code` default: the role routes the child's model.
  const role = requiredDelegationRole(args.role);
  if (!role) return JSON.stringify({ ok: false, label, error: MISSING_ROLE_ERROR });
  const who = await ports.resolve(str(args.as_agent), role);
  if (!who.ok) return JSON.stringify({ ok: false, label, error: who.error });
  const context = str(args.context);
  const started = await ports.handOff.spawn({ label, task, role, ...(context ? { context } : {}), as: who.as });
  return JSON.stringify({ ...started, ...(who.note ? { staffing: who.note } : {}) });
}
