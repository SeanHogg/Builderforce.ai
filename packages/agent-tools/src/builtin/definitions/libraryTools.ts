import { named } from './named.js';
import { B, N, obj, S } from '../builtinToolSchema.js';

export const libraryTools = named({
  'prompts.list': {
    description: 'List prompt-library entries (compact: id/slug/title/category/visibility/author/version/usage + snippet; the prompt body lives in versions), capped by limit (default 50, max 200).',
    parameters: obj({ limit: N }),
    mutates: false,
  },
  'approvals.list': {
    description: 'List the workspace approval rules.',
    parameters: obj({}),
    mutates: false,
  },
  'approvals.create': {
    description: 'Create an approval rule. Auto-approve when estimated cost / files-changed are at or below the given caps; null = ignore that cap.',
    parameters: obj({ name: S, actionType: S, maxEstimatedCost: N, maxFilesChanged: N, isEnabled: B }, ['name']),
    mutates: true,
  },
  'agents.list': {
    description: 'List registered agents in the workspace.',
    parameters: obj({}),
    mutates: false,
  },
  'boards.list': {
    description: 'List project boards in the workspace.',
    parameters: obj({}),
    mutates: false,
  },
  'cron.list': {
    description: 'List scheduled cron jobs in the workspace.',
    parameters: obj({}),
    mutates: false,
  },
  'approvals.delete': {
    description: 'Delete an approval rule by id.',
    parameters: obj({ id: S }, ['id']),
    mutates: true,
  },
});
