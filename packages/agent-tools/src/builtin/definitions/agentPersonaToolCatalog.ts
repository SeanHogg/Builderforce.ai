import { named } from './named.js';
import { obj, S } from '../builtinToolSchema.js';

export const agentPersonaToolCatalog = named({
  'cloud_agents.persona_brief': {
    description:
      'The persona of one of this workspace\'s agents — its name, title and the compiled brief (role, bio, skills, personality) it runs under. '
      + '`agent` accepts the agent id OR its name ("Ada"), matched case-insensitively — including the name without a trailing runtime suffix, so "Bob Developer" matches "Bob Developer (V2 (Container))". '
      + 'Read this to decide WHICH teammate should take a piece of work, or to see what a child would inherit before delegating with spawn_agent { as_agent }. '
      + 'The result carries `roleKeys` — the board roles it can act as (developer, qa-tester, …). A code slice runs AS a developer and a verify slice AS a qa-tester. '
      + 'Pass `role` (e.g. "developer") to require it: an agent without that role comes back as { ok: false } listing the agents that DO hold it. '
      + 'An unknown agent comes back as { ok: false } listing the agents that do exist — pick one of those rather than guessing again.',
    parameters: obj({ agent: S, role: S }, ['agent']),
    mutates: false,
  },
  'cloud_agents.staff_role': {
    description:
      'Staff `role` (e.g. "developer", "qa-tester") on `projectId`: the project\'s capable teammate when there is one, otherwise HIRE a new agent in this workspace holding the role. '
      + 'Either way the agent is pinned to the role and attached to the project. Returns the same persona shape as cloud_agents.persona_brief plus `created`. '
      + 'Pass `taskIds` to assign those tickets to the agent for a LOCAL sub-agent run: the assignment starts no cloud run. '
      + 'spawn_agent / spawn_agents call this themselves for a code or verify slice that has no capable teammate.',
    parameters: obj({ role: S, projectId: { type: 'number' }, taskIds: { type: 'array', items: { type: 'number' } } }, ['role', 'projectId']),
    mutates: true,
  },
});
