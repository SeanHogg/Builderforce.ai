/**
 * The key a manifest agent is read by on every surface (board, room, chat, a scheduled wake): `manifest:<id>`.
 *
 * A LEAF module (no imports) so the API can alias just this subpath (`@builderforce/agent-workforce/manifest-agent-ref`)
 * without loading the workforce graph; `chatEvents.ts` re-exports it, so the package root is unchanged.
 */
export const MANIFEST_AGENT_REF_PREFIX = "manifest:";
export const manifestAgentRef = (agentId: string): string => `${MANIFEST_AGENT_REF_PREFIX}${agentId}`;
export const isManifestAgentRef = (ref: string | null | undefined): ref is string => typeof ref === "string" && ref.startsWith(MANIFEST_AGENT_REF_PREFIX);
/** The agent id behind a `manifest:<id>` ref, or null. */
export const manifestAgentIdOf = (ref: string | null | undefined): string | null => (isManifestAgentRef(ref) ? ref.slice(MANIFEST_AGENT_REF_PREFIX.length) || null : null);
