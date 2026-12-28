import { named } from './named.js';
import { N, obj, S } from '../builtinToolSchema.js';

export const approvalsTools = named({
  'approvals.get': {
    description: 'Get a pending/decided approval request by id.',
    parameters: obj({ id: S }, ['id']),
    mutates: false,
  },
  'approvals.decide': {
    description: 'Approve, reject, or answer an approval request. status: approved|rejected|answered. (Records the decision; does not itself start any downstream run.)',
    parameters: obj({ id: S, status: { type: 'string', enum: ['approved', 'rejected', 'answered'] }, reviewNote: S, responseText: S }, ['id', 'status']),
    mutates: true,
  },
  'prompts.get': {
    description: 'Get a prompt-library entry by id.',
    parameters: obj({ id: S }, ['id']),
    mutates: false,
  },
  'prompts.browse_public': {
    description: 'Browse the public prompt gallery (published prompts across all workspaces).',
    parameters: obj({ q: S, category: S, limit: N }),
    mutates: false,
  },
  'prompts.create': {
    description: 'Create a prompt template (title + body). visibility: private|tenant|public.',
    parameters: obj({ title: S, body: S, description: S, category: S, visibility: { type: 'string', enum: ['private', 'tenant', 'public'] } }, ['title', 'body']),
    mutates: true,
  },
  'prompts.update': {
    description: "Update a prompt entry's metadata (title/description/category/visibility).",
    parameters: obj({ id: S, title: S, description: S, category: S, visibility: S }, ['id']),
    mutates: true,
  },
  'prompts.add_version': {
    description: 'Add a new version (body) to a prompt entry and make it current.',
    parameters: obj({ id: S, body: S, notes: S }, ['id', 'body']),
    mutates: true,
  },
  'prompts.remove': {
    description: 'Delete a prompt entry (and its versions).',
    parameters: obj({ id: S }, ['id']),
    mutates: true,
  },
});
