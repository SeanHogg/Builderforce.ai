import { withAsks, type WorldState } from '@builderforce/agent-world';

/** The host's World with another's agents in it: what they ask, and the files they changed. An agent or ask both have is the host's. */
export function worldOfBoth(host: WorldState, other: WorldState | undefined): WorldState {
  if (!other) return host;
  const agents = new Set(host.agents.map(({ id }) => id));
  const asks = new Set(host.asks.map(({ id }) => id));
  const more = other.agents.filter(({ id }) => !agents.has(id));
  const asked = other.asks.filter(({ id }) => !asks.has(id));
  if (!more.length && !asked.length && !other.files.length) return host;
  return { ...withAsks(host, [...host.asks, ...asked]), agents: [...host.agents, ...more], files: [...host.files, ...other.files] };
}
