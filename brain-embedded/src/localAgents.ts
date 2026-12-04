import type { BrainPersonaChoice } from './brainPersona';

/** A local coding agent the host found or the person registered, as the composer offers it. */
export interface LocalAgentOption {
  id: string;
  label: string;
  available: boolean;
  /** Why it cannot run, e.g. "not installed" (host-translated). */
  detail?: string;
}

/** The persona choices that name a local agent start with this prefix. */
export const LOCAL_AGENT_CHOICE_PREFIX = 'local-agent:';

/** The persona choice that routes a turn to the local agent `id`. */
export function localAgentPersonaChoice(id: string): BrainPersonaChoice {
  return `${LOCAL_AGENT_CHOICE_PREFIX}${id}`;
}

/** The local agent a persona choice names, or undefined when the choice is any other persona. */
export function localAgentIdOf(choice: BrainPersonaChoice | undefined | null): string | undefined {
  return typeof choice === 'string' && choice.startsWith(LOCAL_AGENT_CHOICE_PREFIX)
    ? choice.slice(LOCAL_AGENT_CHOICE_PREFIX.length) || undefined
    : undefined;
}
