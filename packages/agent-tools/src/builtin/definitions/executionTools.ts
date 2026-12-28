import { named } from './named.js';
import { B, N, obj, S } from '../builtinToolSchema.js';

export const executionTools = named({
  'executions.list_recent': {
    description: 'Recent executions across the workspace.',
    parameters: obj({ limit: N }),
    mutates: false,
  },
  'executions.list_active': {
    description: "What's running right now across the fleet (pending / running executions).",
    parameters: obj({}),
    mutates: false,
  },
  'executions.get': {
    description: 'Get one execution by id.',
    parameters: obj({ id: N }, ['id']),
    mutates: false,
  },
  'executions.list_for_task': {
    description: 'Execution history for a task.',
    parameters: obj({ taskId: N }, ['taskId']),
    mutates: false,
  },
  'executions.trace': {
    description: 'Execution trace: usage snapshots + tool-call audit (+ the durable steering thread).',
    parameters: obj({ id: N }, ['id']),
    mutates: false,
  },
  'executions.task_file_changes': {
    description: 'Files an agent created/modified/deleted for a task.',
    parameters: obj({ taskId: N }, ['taskId']),
    mutates: false,
  },
  'executions.submit': {
    mutates: true,
  },
  'executions.cancel': {
    description: 'Cancel a running/queued execution.',
    parameters: obj({ id: N }, ['id']),
    mutates: true,
  },
  'executions.post_message': {
    description: 'Send a follow-up direction to a running execution (steer it mid-run).',
    parameters: obj({ id: N, text: S }, ['id', 'text']),
    mutates: true,
  },
  'quality.list_error_groups': {
    description: 'List production error groups (fingerprint-grouped runtime errors), newest first. Optionally filter by project, status (unresolved/resolved/ignored/fixing), or level (fatal/error/warning/info). Use this to see what is breaking, then search_code/read_file the referenced code and fix it.',
    parameters: obj({ projectId: N, status: S, level: S, limit: N }),
    mutates: false,
  },
  'quality.get_error_group': {
    description: 'Get one error group by id — fingerprint, title, culprit, level, status, event/user counts, environment, release, a sample payload, and any linked task.',
    parameters: obj({ id: S }, ['id']),
    mutates: false,
  },
  'agent_hosts.list': {
    description: 'List registered self-hosted agent hosts.',
    parameters: obj({}),
    mutates: false,
  },
  'agent_host_projects.list': {
    description: 'Projects associated with an agent host.',
    parameters: obj({ agentHostId: N }, ['agentHostId']),
    mutates: false,
  },
  'usage_snapshots.list': {
    description: 'Token usage snapshots for an agent host.',
    parameters: obj({ agentHostId: N, limit: N }, ['agentHostId']),
    mutates: false,
  },
  'agent_hosts.register': {
    description: 'Register a new agent host (returns a one-time API key).',
    parameters: obj({ name: S }, ['name']),
    mutates: true,
  },
  'agent_hosts.deregister': {
    description: 'Deregister an agent host (revokes its key).',
    parameters: obj({ agentHostId: N }, ['agentHostId']),
    mutates: true,
  },
  'agent_hosts.tool_audit': {
    description: 'Tool-call audit events for an agent host.',
    parameters: obj({ agentHostId: N, runId: S, limit: N }, ['agentHostId']),
    mutates: false,
  },
  'agent_host_config.get': {
    description: 'Get an agent host’s runtime config JSON.',
    parameters: obj({ agentHostId: N }, ['agentHostId']),
    mutates: false,
  },
  'agent_host_config.update': {
    description: 'Replace an agent host’s runtime config JSON.',
    parameters: obj({ agentHostId: N, config: obj({}) }, ['agentHostId', 'config']),
    mutates: true,
  },
  'agent_host_projects.assign': {
    description: 'Associate a project with an agent host.',
    parameters: obj({ agentHostId: N, projectId: N, role: S }, ['agentHostId', 'projectId']),
    mutates: true,
  },
  'agent_host_projects.unassign': {
    description: 'Remove a project↔agent-host association.',
    parameters: obj({ agentHostId: N, projectId: N }, ['agentHostId', 'projectId']),
    mutates: true,
  },
  'agent_host_skills.list': {
    description: 'Skills assigned directly to an agent host (host scope; tenant-wide grants are not included).',
    parameters: obj({ agentHostId: N }, ['agentHostId']),
    mutates: false,
  },
  'agent_host_skills.assign': {
    description: 'Assign a skill to an agent host.',
    parameters: obj({ agentHostId: N, skillSlug: S }, ['agentHostId', 'skillSlug']),
    mutates: true,
  },
  'agent_host_skills.revoke': {
    description: "Revoke a skill from an agent host (by the host id and the skill's slug).",
    parameters: obj({ agentHostId: N, skillSlug: S }, ['agentHostId', 'skillSlug']),
    mutates: true,
  },
  'channels.list': {
    description: 'List messaging channels on an agent host.',
    parameters: obj({ agentHostId: N }, ['agentHostId']),
    mutates: false,
  },
  'channels.create': {
    description: 'Create a messaging channel (whatsapp/telegram/slack/discord/teams/webhook…).',
    parameters: obj({ agentHostId: N, platform: S, name: S, config: S, enabled: B }, ['agentHostId', 'platform', 'name']),
    mutates: true,
  },
  'channels.update': {
    description: 'Update a messaging channel.',
    parameters: obj({ agentHostId: N, channelId: S, name: S, config: S, enabled: B }, ['agentHostId', 'channelId']),
    mutates: true,
  },
  'channels.delete': {
    description: 'Delete a messaging channel.',
    parameters: obj({ agentHostId: N, channelId: S }, ['agentHostId', 'channelId']),
    mutates: true,
  },
  'workspace.list_directories': {
    description: 'List synced directories on an agent host.',
    parameters: obj({ agentHostId: N }, ['agentHostId']),
    mutates: false,
  },
  'workspace.list_files': {
    description: 'List files in a synced directory.',
    parameters: obj({ agentHostId: N, directoryId: N }, ['agentHostId', 'directoryId']),
    mutates: false,
  },
  'workspace.trigger_sync': {
    description: 'Trigger a directory re-sync on an agent host.',
    parameters: obj({ agentHostId: N, directoryId: N }, ['agentHostId', 'directoryId']),
    mutates: true,
  },
  'dispatch.send': {
    description: 'Send a command payload to an agent host via the relay.',
    parameters: obj({ agentHostId: N, payload: obj({}) }, ['agentHostId', 'payload']),
    mutates: true,
  },
  'boards.dispatches': {
    description: 'Live per-agent dispatch status across a board.',
    parameters: obj({ boardId: S }, ['boardId']),
    mutates: false,
  },
  'agents_published.hire': {
    description: 'Hire (acquire) a marketplace agent for this workspace.',
    parameters: obj({ agentId: S }, ['agentId']),
    mutates: true,
  },
  'marketplace_stats.get_stats': {
    description: 'Likes/installs for artifacts.',
    parameters: obj({ type: { type: 'string', enum: ['skill', 'persona', 'agent'] }, slugs: { type: 'array', items: S } }, ['type', 'slugs']),
    mutates: false,
  },
  'marketplace_stats.toggle_like': {
    description: 'Like/unlike an artifact.',
    parameters: obj({ type: S, artifactSlug: S }, ['type', 'artifactSlug']),
    mutates: true,
  },
});
