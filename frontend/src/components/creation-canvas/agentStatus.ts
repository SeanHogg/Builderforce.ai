/**
 * An agent's status, DERIVED from what it holds.
 *
 * "Needs setup" was only the static `createData` default, so an agent authored with
 * full instructions still read "Needs setup" forever. The status is a function of the
 * fields; this is the one place that decides. It is READ, never written: by the render
 * helper `useAgentStatusLabel` (node chrome, outline, brain surface, agent body) and by the
 * model-facing snapshot (`creationObjectAiContext`).
 *
 * Empty, "Needs setup" and "Ready" are DERIVED (both ways); a status somebody or something
 * chose ("Tested", "Draft", a run state) passes through. Never stored: read it, don't write it.
 */
export const AGENT_NEEDS_SETUP = 'Needs setup';
export const AGENT_READY = 'Ready';

const hasText = (value: unknown): boolean => typeof value === 'string' && value.trim() !== '';

/** Whether the agent carries the direction (instructions or personality) that makes it operational. */
export function agentIsConfigured(data: { instructions?: unknown; personality?: unknown }): boolean {
  return hasText(data.instructions) || hasText(data.personality);
}

/** What the model is told when an agent has no model of its own: the truth, never an invented model name. */
export const AGENT_DEFAULT_MODEL = "default (the workspace's default model)";

/**
 * The model an agent is CONFIGURED with, as the model-facing snapshot reads it. An agent with no model (or the
 * "auto" choice) uses the workspace's default, so that is what it is told; a chosen model passes through.
 */
export function resolveAgentModel(data: { model?: unknown }): string {
  const model = typeof data.model === 'string' ? data.model.trim() : '';
  return model === '' || model.toLowerCase() === 'auto' ? AGENT_DEFAULT_MODEL : model;
}

/** The status to show or store for `data`; non-agents and chosen statuses come back as they are. */
export function resolveAgentStatus(data: { kind?: unknown; status?: unknown; instructions?: unknown; personality?: unknown }): string | undefined {
  const status = typeof data.status === 'string' ? data.status : undefined;
  if (data.kind !== 'agent') return status;
  // Two-way, from the data at read time: clearing the instructions reads "Needs setup" again.
  // Nothing persists the derived value, so it can never go stale.
  const derived = !status || status === AGENT_NEEDS_SETUP || status === AGENT_READY;
  if (!derived) return status;
  return agentIsConfigured(data) ? AGENT_READY : AGENT_NEEDS_SETUP;
}
