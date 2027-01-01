/**
 * WHO an agent in a session is — the kinds a `canvas` assignment may name and how each is spelled in `agent_ref`.
 *
 *   builtin     a seat of the built-in executive team, `seat:<domain>` (`DOMAIN_MANIFEST`)
 *   manifest    an agent the session's app declares, `manifest:<id>`
 *   workforce   a workspace agent, `ide_agents.id`
 *   registered  a registered external agent, its id
 *
 * The prefix and the kind must agree, so one agent has one spelling and "one assignment per agent and session" holds.
 */
import { MANIFEST_AGENT_REF_PREFIX, manifestAgentIdOf, manifestAgentRef } from '@builderforce/agent-workforce/manifest-agent-ref';
import { DOMAIN_MANIFEST } from '../../kernel/DomainService';

export const SESSION_AGENT_KINDS = ['builtin', 'manifest', 'workforce', 'registered'] as const;
export type SessionAgentKind = (typeof SESSION_AGENT_KINDS)[number];

export const SEAT_AGENT_REF_PREFIX = 'seat:';
/** `agent_assignments.agent_ref` is varchar(64). */
export const SESSION_AGENT_REF_MAX = 64;

/** True for a built-in executive: it acts in a session only through an assignment. */
export const isSeatAgentRef = (ref: string): boolean => ref.startsWith(SEAT_AGENT_REF_PREFIX);

const SPELLED: Readonly<Record<SessionAgentKind, (ref: string) => boolean>> = {
  builtin: (ref) => isSeatAgentRef(ref) && Object.hasOwn(DOMAIN_MANIFEST, ref.slice(SEAT_AGENT_REF_PREFIX.length)),
  manifest: (ref) => manifestAgentIdOf(ref) !== null,
  workforce: (ref) => !isSeatAgentRef(ref) && !ref.startsWith(MANIFEST_AGENT_REF_PREFIX),
  registered: (ref) => !isSeatAgentRef(ref) && !ref.startsWith(MANIFEST_AGENT_REF_PREFIX),
};

/** True when `ref` is how an agent of `kind` is spelled. */
export function isSessionAgentRef(kind: SessionAgentKind, ref: string): boolean {
  return ref.length > 0 && ref.length <= SESSION_AGENT_REF_MAX && ref.trim() === ref && SPELLED[kind](ref);
}

/**
 * The assignment refs a caller's `agent.id` may stand for. The canvas-tool route has always taken a manifest agent's BARE id,
 * so that spelling is tried beside the id as given.
 */
export function agentRefsOf(id: string): readonly string[] {
  return manifestAgentIdOf(id) !== null || isSeatAgentRef(id) ? [id] : [manifestAgentRef(id), id];
}

/** The manifest id behind a caller's `agent.id`, in either spelling. */
export const manifestIdOfCaller = (id: string): string => manifestAgentIdOf(id) ?? id;
