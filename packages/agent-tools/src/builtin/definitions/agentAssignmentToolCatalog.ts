import { named } from './named.js';
import { N, obj, S } from '../builtinToolSchema.js';

export const agentAssignmentToolCatalog = named({
  'project_agents.list': {
    description: 'List agents staffed on a project.',
    parameters: obj({ projectId: N }, ['projectId']),
    mutates: false,
  },
  'project_agents.add': {
    description: 'Staff an agent on a project. agentKind: workforce|registered.',
    parameters: obj({ projectId: N, agentKind: { type: 'string', enum: ['workforce', 'registered'] }, agentRef: S, name: S, role: S }, ['projectId', 'agentKind', 'agentRef', 'name']),
    mutates: true,
  },
  'project_agents.remove': {
    description: 'Remove an agent from a project (by assignment id or its numeric handle).',
    parameters: obj({ id: S }, ['id']),
    mutates: true,
  },
  'agent_assignments.list': {
    description: 'List agents assigned to a scope (project/workflow/security/swimlane/brain/global/workspace).',
    parameters: obj({ scope: S, scopeId: S }, ['scope']),
    mutates: false,
  },
  'agent_assignments.assign': {
    description: 'Assign a registered agent to a scope (project/workflow/security/swimlane/brain/global/workspace). A workspace identity takes no scopeId.',
    parameters: obj({ agentKind: S, agentRef: S, scope: S, scopeId: S, role: S }, ['agentKind', 'agentRef', 'scope']),
    mutates: true,
  },
  'agent_assignments.remove': {
    description: 'Remove an agent assignment by id.',
    parameters: obj({ id: S }, ['id']),
    mutates: true,
  },
});
