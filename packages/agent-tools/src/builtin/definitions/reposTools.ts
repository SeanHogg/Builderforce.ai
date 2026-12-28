import { named } from './named.js';
import { B, N, obj, S } from '../builtinToolSchema.js';

export const reposTools = named({
  'repos.list': {
    description: 'List git repositories linked to a project.',
    parameters: obj({ projectId: N }, ['projectId']),
    mutates: false,
  },
  'repos.list_pull_requests': {
    description: 'List pull requests for a project.',
    parameters: obj({ projectId: N }, ['projectId']),
    mutates: false,
  },
  'repos.pull_request_diff_summary': {
    description: 'Summarize a task or pull request diff by file category (code, test, docs, config, migration, asset, other), including per-file additions/deletions, category totals, and docsOnly/codeChanged flags. Prefer taskId; the platform resolves its recorded PR or branch changes.',
    parameters: obj({ taskId: N, prNumber: N, projectId: N }),
    mutates: false,
  },
  'repos.add': {
    description: 'Link a git repository to a project (a plain catalog row). provider: github|gitlab|bitbucket. Pass credentialId to bind an access key.',
    parameters: obj({ projectId: N, provider: S, owner: S, repo: S, defaultBranch: S, isDefault: B, credentialId: S }, ['projectId', 'provider', 'owner', 'repo']),
    mutates: true,
  },
  'repos.update': {
    description: 'Update a linked repository (defaultBranch/isDefault/credentialId).',
    parameters: obj({ id: S, defaultBranch: S, isDefault: B, credentialId: S }, ['id']),
    mutates: true,
  },
  'repos.set_default': {
    description: 'Mark a repository as the project default (clears the flag on the project’s other repos).',
    parameters: obj({ id: S }, ['id']),
    mutates: true,
  },
  'chat_sessions.list': {
    description: 'List chat sessions on an agent host.',
    parameters: obj({ agentHostId: N }, ['agentHostId']),
    mutates: false,
  },
  'chat_sessions.list_all': {
    description: 'Recent chat sessions across the workspace.',
    parameters: obj({ limit: N }),
    mutates: false,
  },
  'chat_sessions.get_messages': {
    description: 'Messages in a chat session (verified via the tenant+segment-scoped parent session).',
    parameters: obj({ sessionId: N, limit: N }, ['sessionId']),
    mutates: false,
  },
  'provider_keys.list': {
    description: 'Which LLM providers the workspace has a key configured for (no secrets returned).',
    parameters: obj({}),
    mutates: false,
  },
  'embed.get_config': {
    description: 'Get the workspace embed configuration (enabled + capabilities).',
    parameters: obj({}),
    mutates: false,
  },
  'embed.set_config': {
    description: 'Enable/disable embed + set capabilities. capabilities is a subset of product|agile|security.',
    parameters: obj({ enabled: B, capabilities: { type: 'array', items: { type: 'string', enum: ['product', 'agile', 'security'] } }, consentAcknowledged: B }, ['enabled', 'capabilities']),
    mutates: true,
  },
  'repos.remove': {
    description: 'Unlink a repository.',
    parameters: obj({ id: S }, ['id']),
    mutates: true,
  },
});
