import { named } from './named.js';
import { B, N, obj, S } from '../builtinToolSchema.js';

export const projectsTools = named({
  'projects.list': {
    description: 'List projects (compact: id/key/name/status/modality + a short description snippet), capped by limit (default 50, max 200). Use projects.get for one project\'s full detail.',
    parameters: obj({ limit: N }),
    mutates: false,
  },
  'projects.get': {
    description: 'Get one project by id.',
    parameters: obj({ id: N }, ['id']),
    mutates: false,
  },
  'projects.create': {
    description: 'Create a new project. modality: designer (app builder) | mobile (phone app) | video | llm.',
    parameters: obj({ name: S, description: S, template: S, modality: { type: 'string', enum: ['designer', 'mobile', 'video', 'llm'] } }, ['name']),
    mutates: true,
  },
  'projects.update': {
    description: "Update a project's name/description/status/modality.",
    parameters: obj({ id: N, name: S, description: S, status: S, modality: S }, ['id']),
    mutates: true,
  },
  'projects.delete': {
    description: 'Delete a project permanently.',
    parameters: obj({ id: N }, ['id']),
    mutates: true,
  },
  'companies.list': {
    description: 'List companies in this tenant.',
    parameters: obj({}),
    mutates: false,
  },
  'companies.get': {
    description: 'Get a company and its attached projects.',
    parameters: obj({ id: N }, ['id']),
    mutates: false,
  },
  'companies.unassigned_projects': {
    description: 'Projects not yet assigned to any company.',
    parameters: obj({}),
    mutates: false,
  },
  'companies.create': {
    description: 'Create a company to group (consolidate) projects under.',
    parameters: obj({ name: S, website: S, stage: S, sector: S, country: S, headcount: N, arr: S, valuation: S, currency: S, isPortfolio: B }, ['name']),
    mutates: true,
  },
  'projects.assign_company': {
    description: 'Assign (consolidate) a project under a company.',
    parameters: obj({ projectId: N, companyId: N }, ['projectId', 'companyId']),
    mutates: true,
  },
  'projects.unassign_company': {
    description: "Remove a project's company assignment.",
    parameters: obj({ projectId: N, companyId: N }, ['projectId', 'companyId']),
    mutates: true,
  },
  'project_facts.recall': {
    description: 'Recall durable facts remembered for a project — the shared memory every agent (cloud/on-prem/editor) reads. Optionally rank by a query.',
    parameters: obj({ projectId: N, query: S, limit: N }, ['projectId']),
    mutates: false,
  },
  'project_facts.remember': {
    description: 'Remember a durable fact about a project under a STABLE key (write-through: a new fact for the same key REPLACES the old one, never duplicates). Shared with every agent on the project — use for decisions, conventions, and locations worth recalling across runs and surfaces.',
    parameters: obj({
      projectId: N, key: S, content: S,
      fileAnchors: { type: 'array', items: obj({ path: S, contentHash: S, line: N }) },
    }, ['projectId', 'key', 'content']),
    mutates: false,
  },
  'team_chat.read': {
    description: 'Read the recent transcript of the team chat — the shared group conversation for a team. Scope it: pass projectId for that project\'s team chat, teamId for a named workforce team\'s chat, or omit both for the tenant-wide "broader team" chat. Returns { chatId, messages } (oldest→newest), capped by limit (default 30, max 100).',
    parameters: obj({ projectId: N, teamId: N, limit: N }),
    mutates: false,
  },
  'team_chat.post': {
    description: 'Post a message INTO the team chat so the whole team sees it — e.g. ask everyone for a status update on their tickets, or share a burndown / summary. Scope it: pass projectId for that project\'s team chat, teamId for a named workforce team\'s chat, or omit both for the tenant-wide "broader team" chat. `fromName` is your display name (e.g. "Project Manager") for attribution. Returns { chatId, message }.',
    parameters: obj({ message: S, projectId: N, teamId: N, fromName: S }, ['message']),
    mutates: true,
  },
  'attachments.read': {
    description: 'Read the text of a file the user ATTACHED to this chat (a Brain upload — e.g. a roadmap/spec .md, .txt, .csv, .json). `key` is the path AFTER `/uploads/` in the attachment URL (e.g. "12/ab.../1699-x.md"). Large files are paginated: `offset` is a character index (default 0), `limit` caps returned chars (default 20000, max 100000). Returns { key, content, offset, returned, total, truncated }; when `truncated`, call again with offset = offset + returned. Use this to actually READ an attachment instead of guessing — including when a direct fetch reported the file "too large".',
    parameters: obj({ key: S, offset: N, limit: N }, ['key']),
    mutates: false,
  },
  'attachments.write': {
    description: 'Overwrite the text of an attached file (Brain upload) IN PLACE — e.g. to write traceability IDs back into a roadmap the user attached. `key` is the path after `/uploads/` in the attachment URL; `content` is the FULL new document (this REPLACES the file — it is NOT a patch, so read it first with attachments.read, edit the whole thing in memory, then write it all back). Text files only. Returns { key, size, updated }. This is the ONLY way to persist a change to an attached file — there is no other "save" / "update the file" path for an upload, so never tell the user you saved or updated an attachment unless an attachments.write call has actually succeeded.',
    parameters: obj({ key: S, content: S }, ['key', 'content']),
    mutates: true,
  },
});
