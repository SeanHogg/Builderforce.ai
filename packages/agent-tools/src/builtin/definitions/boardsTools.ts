import { named } from './named.js';
import { N, obj, S } from '../builtinToolSchema.js';

export const boardsTools = named({
  'boards.get': {
    description: 'Get an autonomous board (with its swimlanes).',
    parameters: obj({ boardId: S }, ['boardId']),
    mutates: false,
  },
  'boards.create': {
    description: 'Find-or-create the autonomous board for a project (one board per project — returns the existing board if one already exists).',
    parameters: obj({ projectId: N, name: S, maxConcurrentTickets: N }, ['projectId', 'name']),
    mutates: true,
  },
  'boards.update': {
    description: 'Update a board (name/maxConcurrentTickets).',
    parameters: obj({ boardId: S, name: S, maxConcurrentTickets: N }, ['boardId']),
    mutates: true,
  },
  'boards.remove': {
    description: 'Delete a board.',
    parameters: obj({ boardId: S }, ['boardId']),
    mutates: true,
  },
  'swimlanes.list': {
    description: "List a board's swimlanes.",
    parameters: obj({ boardId: S }, ['boardId']),
    mutates: false,
  },
  'swimlanes.create': {
    description: 'Create a swimlane (stage) on a board.',
    parameters: obj({ boardId: S, key: S, name: S, position: N }, ['boardId', 'key', 'name']),
    mutates: true,
  },
  'swimlanes.remove': {
    description: 'Delete a swimlane.',
    parameters: obj({ boardId: S, laneId: S }, ['boardId', 'laneId']),
    mutates: true,
  },
  'swimlane_agents.list': {
    description: 'Agents assigned to a swimlane.',
    parameters: obj({ boardId: S, laneId: S }, ['boardId', 'laneId']),
    mutates: false,
  },
  'swimlane_agents.create': {
    description: 'Assign an agent to a swimlane. agentKind: workforce|registered.',
    parameters: obj({ boardId: S, laneId: S, agentKind: { type: 'string', enum: ['workforce', 'registered'] }, agentRef: S, role: S, model: S }, ['boardId', 'laneId', 'agentKind', 'agentRef']),
    mutates: true,
  },
  'swimlane_agents.remove': {
    description: 'Unassign an agent from a swimlane.',
    parameters: obj({ boardId: S, laneId: S, id: S }, ['boardId', 'laneId', 'id']),
    mutates: true,
  },
});
