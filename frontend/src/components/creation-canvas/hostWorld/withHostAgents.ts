import type { WorldAgent } from '@builderforce/agent-world';
import type { HostOffice } from '@builderforce/knowledge-graph-view';
import type { RoomBindingLists } from '@builderforce/knowledge-graph-view/room-designer';

/** The account's lists, with the agents in the host's World now first: those ids are the ones that come to stand at the piece. */
export function withHostAgents({ choices, ...lists }: RoomBindingLists, agents: readonly Pick<WorldAgent, 'id' | 'name' | 'role'>[], keepsAPlace: HostOffice['keepsAPlace']): RoomBindingLists {
  const here = agents.filter(({ id }) => keepsAPlace(id)).map(({ id, name, role }) => ({ id, name: name ?? role ?? id }));
  const ids = new Set(here.map(({ id }) => id));
  return { ...lists, choices: { ...choices, agent: [...here, ...(choices.agent ?? []).filter(({ id }) => !ids.has(id))] } };
}
