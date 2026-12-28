import { named } from './named.js';
import { B, N, obj, S } from '../builtinToolSchema.js';

export const cloudAgentsTools = named({
  'cron.create': {
    description: 'Create a cron job (name + cron schedule) on an agent host.',
    parameters: obj({ agentHostId: N, name: S, schedule: S, taskId: N, projectId: N, enabled: B }, ['agentHostId', 'name', 'schedule']),
    mutates: true,
  },
  'cron.update': {
    description: 'Update a cron job (name/schedule/enabled).',
    parameters: obj({ jobId: S, name: S, schedule: S, enabled: B }, ['jobId']),
    mutates: true,
  },
  'cron.delete': {
    description: 'Delete a cron job by id.',
    parameters: obj({ jobId: S }, ['jobId']),
    mutates: true,
  },
  'cloud_agents.list_mine': {
    description: "The workspace's own cloud agents (any publish state).",
    parameters: obj({}),
    mutates: false,
  },
  'cloud_agents.list_purchased': {
    description: 'Cloud agents this workspace acquired from the marketplace.',
    parameters: obj({}),
    mutates: false,
  },
  'cloud_agents.create': {
    description: 'Create (hire) a workspace agent. Give it the delivery roles it should fill with roleKeys (e.g. ["developer"] for a Developer who takes code slices, ["qa-tester"] for QA) — that is what lets spawn_agent/spawn_agents run a slice AS it. The engine is always the current agent version (no selection).',
    mutates: true,
  },
  'cloud_agents.update': {
    description: 'Update a cloud agent (metadata, delivery roleKeys, or publish status).',
    mutates: true,
  },
  'agents_published.list': {
    description: 'List published workforce agents (the public marketplace registry).',
    parameters: obj({}),
    mutates: false,
  },
  'agents_published.get': {
    description: 'Get a published marketplace agent by id.',
    parameters: obj({ agentId: S }, ['agentId']),
    mutates: false,
  },
  'skills_marketplace.list': {
    description: 'Browse published marketplace skills (public).',
    parameters: obj({ category: S, q: S, limit: N }),
    mutates: false,
  },
  'artifact_assignments.list': {
    description: 'List artifacts (skill/persona) assigned to a scope.',
    parameters: obj({ scope: S, scopeId: N, artifactType: { type: 'string', enum: ['skill', 'persona', 'agent'] } }, ['scope', 'scopeId']),
    mutates: false,
  },
  'artifact_assignments.assign': {
    description: 'Attach a skill or persona artifact to a scope.',
    parameters: obj({ artifactType: { type: 'string', enum: ['skill', 'persona', 'agent'] }, artifactSlug: S, scope: S, scopeId: N, config: S }, ['artifactType', 'artifactSlug', 'scope', 'scopeId']),
    mutates: true,
  },
  'artifact_assignments.unassign': {
    description: 'Detach an artifact from a scope.',
    parameters: obj({ artifactType: { type: 'string', enum: ['skill', 'persona', 'agent'] }, artifactSlug: S, scope: S, scopeId: N }, ['artifactType', 'artifactSlug', 'scope', 'scopeId']),
    mutates: true,
  },
  'cloud_agents.delete': {
    description: 'Delete a cloud agent.',
    parameters: obj({ agentId: S }, ['agentId']),
    mutates: true,
  },
});
