/**
 * The `agent_ref` a MANIFEST agent's own memory lives under (`agent_memory`, scope `agent`, migration 1406).
 *
 * A manifest agent id (`writer`) is only unique inside its manifest, so it is qualified by the workspace scope the
 * workforce runs in (a project or session id): two apps' `writer` agents never share memory. `agent_ref` is
 * VARCHAR(64), so a long pair keeps a readable tail of the agent id behind a hash of the whole pair.
 * Pure: no IO. The one place the rule lives; the client sends the two parts and never composes the ref.
 */

export const WORKFORCE_AGENT_REF_MAX = 64;
const PREFIX = 'wf:';
const TAIL_CHARS = 40;

/** 32-bit FNV-1a with a seed, as 8 hex chars. Two seeds make a 64-bit tag: collisions are not a practical concern here. */
function fnv1a(text: string, seed: number): string {
  let hash = seed >>> 0;
  for (let i = 0; i < text.length; i += 1) {
    hash ^= text.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193) >>> 0;
  }
  return hash.toString(16).padStart(8, '0');
}

export function workforceAgentRef(scope: string, agentId: string): string {
  const scopeId = scope.trim();
  const agent = agentId.trim();
  const plain = `${PREFIX}${scopeId}:${agent}`;
  if (plain.length <= WORKFORCE_AGENT_REF_MAX) return plain;
  const whole = `${scopeId}\u0000${agent}`;
  return `${PREFIX}${fnv1a(whole, 0x811c9dc5)}${fnv1a(whole, 0x9747b28c)}:${agent.slice(-TAIL_CHARS)}`;
}
