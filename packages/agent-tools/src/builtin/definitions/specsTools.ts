import { named } from './named.js';
import { N, obj, S } from '../builtinToolSchema.js';

export const specsTools = named({
  'workflows.list': {
    description: 'List workflow runs (compact: id/type/status/runtime + timestamps + a description snippet), capped by limit (default 50, max 200).',
    parameters: obj({ limit: N }),
    mutates: false,
  },
  'workflows.get': {
    description: 'Get one workflow by id.',
    parameters: obj({ id: S }, ['id']),
    mutates: false,
  },
  'specs.list': {
    description: 'List specs / PRDs (compact: id/projectId/goal/status/kind + a short PRD snippet), optionally filtered by project, capped by limit (default 50, max 200). Use specs.get for one spec\'s full PRD / arch-spec / task-list body.',
    parameters: obj({ projectId: N, limit: N }),
    mutates: false,
  },
  'specs.get': {
    description: 'Get one spec / PRD by id.',
    parameters: obj({ id: S }, ['id']),
    mutates: false,
  },
  'specs.create': {
    description: 'Create a spec / PRD. goal is required; optionally attach to a project and include the PRD body.',
    parameters: obj({ goal: S, projectId: N, prd: S }, ['goal']),
    mutates: true,
  },
  'specs.import': {
    description: 'Import a spec / PRD from a GitHub Issue, Linear issue, or Jira ticket using the project\'s board_connections credentials. Idempotent on (provider, externalId). Optionally link the spec to a task as its primary PRD. Params: projectId + externalId required; provider (github|jira|linear) or connectionId when the project has several board connections; optional taskId.',
    parameters: obj({ projectId: N, externalId: S, provider: S, connectionId: S, taskId: N }, ['projectId', 'externalId']),
    mutates: true,
  },
  'specs.delete': {
    description: 'Delete a spec / PRD by id.',
    parameters: obj({ id: S }, ['id']),
    mutates: true,
  },
});
