/**
 * An agent's status and model, DERIVED from what it holds.
 *
 * The model is read the same way: empty or "auto" (any case) means the workspace's default, and
 * `resolveAgentModel` is what the model-facing snapshot says about it, so an agent is never credited with a
 * model nobody configured. `isAutoModel` is the one "is this the default" check every consumer shares.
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
import { isTenantModelRef } from '@builderforce/model-artifact';
import { AGENT_DEFAULT_MODEL, AGENT_TENANT_MODEL } from '@/lib/canvasReplyStyleRule';

export const AGENT_NEEDS_SETUP = 'Needs setup';
export const AGENT_READY = 'Ready';

const hasText = (value: unknown): boolean => typeof value === 'string' && value.trim() !== '';

/** Whether the agent carries the direction (instructions or personality) that makes it operational. */
export function agentIsConfigured(data: { instructions?: unknown; personality?: unknown }): boolean {
  return hasText(data.instructions) || hasText(data.personality);
}

/** The stored value for "no model of its own": the agent uses the workspace's default. */
export const AGENT_MODEL_AUTO = 'auto';

/** Whether a stored model means "the workspace default": empty, or "auto" in any case, with or without padding. */
export function isAutoModel(value: unknown): boolean {
  return typeof value !== 'string' || value.trim() === '' || value.trim().toLowerCase() === AGENT_MODEL_AUTO;
}

/** The `baseModel` a saved agent is sent with: its chosen model, trimmed; undefined for the workspace default. */
export function agentBaseModel(model: unknown): string | undefined {
  return isAutoModel(model) ? undefined : String(model).trim();
}

/**
 * The model an agent is CONFIGURED with, as the model-facing snapshot reads it. An agent with no model (or the
 * "auto" choice) uses the workspace's default, so that is what it is told; a chosen model passes through. A
 * tenant's `tenant_model:<slug>` ref is plumbing, not a name, and its display name is not reachable without a
 * fetch, so it reads as a workspace-configured model.
 */
export function resolveAgentModel(data: { model?: unknown }): string {
  if (isAutoModel(data.model)) return AGENT_DEFAULT_MODEL;
  const model = String(data.model).trim();
  return isTenantModelRef(model) ? AGENT_TENANT_MODEL : model;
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
