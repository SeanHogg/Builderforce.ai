/**
 * projects built-in tools — the `projects` slice of the platform CATALOG, extracted verbatim from
 * `builtinMcpService.ts` (order preserved; the composer spreads it in place).
 */

import { reportCaughtError } from '../../observability/caughtErrorReporter';
import { clampLimit } from '../listProjection';
import { afterBrainProjectCreate, ensureProjectCodingTarget } from '../../project/ensureProjectCodingTarget';
import { listCompanies, companyDetail, unassignedProjects } from '../../investor/companyWorkspace';
import { ProjectStatus } from '../../../domain/shared/types';
import { BrainService } from '../../brain/BrainService';
import { hostDirectoryHashReader, parseFactFileAnchors } from '../projectFactsStore';
import { recallProjectFacts } from '../projectFactsRecall';
import { writeProjectFact } from '../../knowledge/writeProjectFact';
import { B, N, num, obj, S, str } from '../builtinToolSchema';
import { type BuiltinTool } from '../builtinToolContext';
import { idArg } from '../builtinToolIds';
import { isAttachmentKeyOwnedByTenant } from '../../assets/tenantAssetStore';
import { routeReplayTool } from './toolFactories';
import { compactRow, listEnvelope, PROJECT_LIST_FIELDS } from './shared';

export const PROJECTS_TOOLS: BuiltinTool[] = [
  // ---- Projects ----
  {
    tool: 'projects.list', mutates: false,
    description: 'List projects (compact: id/key/name/status/modality + a short description snippet), capped by limit (default 50, max 200). Use projects.get for one project\'s full detail.',
    parameters: obj({ limit: N }),
    run: async (ctx, a) => {
      const rows = (await ctx.projects.listProjects(ctx.tenantId)).map((p) => compactRow(p.toPlain() as unknown as Record<string, unknown>, PROJECT_LIST_FIELDS, 'description'));
      return listEnvelope('projects', rows, clampLimit(a.limit));
    },
  },
  { tool: 'projects.get', mutates: false, description: 'Get one project by id.', parameters: obj({ id: N }, ['id']), run: (ctx, a) => ctx.projects.getProject(idArg(a.id, 'id'), ctx.tenantId).then((p) => p.toPlain()) },
  {
    tool: 'projects.create', mutates: true,
    description: 'Create a new project. modality: designer (app builder) | mobile (phone app) | video | llm.',
    parameters: obj({ name: S, description: S, template: S, modality: { type: 'string', enum: ['designer', 'mobile', 'video', 'llm'] } }, ['name']),
    run: async (ctx, a) => {
      const name = str(a.name).trim();
      if (!name) throw new Error('name is required');
      // Collision-safe: re-derives the key if a concurrent create wins it.
      const p = await ctx.projects.createProjectWithGeneratedKey({
        tenantId: ctx.tenantId,
        name,
        description: a.description != null ? str(a.description) : null,
        template: a.template != null ? str(a.template) : null,
        modality: a.modality != null ? str(a.modality) : null,
      });
      // Ticket 3089: Brain/MCP create used to mint a bare `projects` row. The
      // board-dispatched coder then had neither a git repo nor an IDE workspace
      // and returned prose. Provision + IDE bind is best-effort so a workspace
      // hiccup never undoes a project the caller has already been told about.
      try {
        if (ctx.env) {
          await afterBrainProjectCreate(ctx.env, ctx.db, ctx.tenantId, p);
        } else {
          await ensureProjectCodingTarget(ctx.db, ctx.tenantId, p);
        }
      } catch (error) {
        reportCaughtError(error, { source: 'application/llm/builtin/projectsTools.ts', operation: 'afterBrainProjectCreate' });
      }
      return p.toPlain();
    },
  },
  {
    tool: 'projects.update', mutates: true,
    description: "Update a project's name/description/status/modality.",
    parameters: obj({ id: N, name: S, description: S, status: S, modality: S }, ['id']),
    run: (ctx, a) => ctx.projects.updateProject(idArg(a.id, 'id'), {
      name: a.name != null ? str(a.name) : undefined,
      description: a.description != null ? str(a.description) : undefined,
      status: a.status != null ? (str(a.status) as ProjectStatus) : undefined,
      modality: a.modality != null ? str(a.modality) : undefined,
    }, ctx.tenantId).then((p) => p.toPlain()),
  },
  { tool: 'projects.delete', mutates: true, description: 'Delete a project permanently.', parameters: obj({ id: N }, ['id']), run: (ctx, a) => ctx.projects.deleteProject(idArg(a.id, 'id'), ctx.tenantId).then(() => ({ deleted: idArg(a.id, 'id') })) },

  // ---- Companies (investor pack) — consolidate projects under a company ----
  { tool: 'companies.list', mutates: false, description: 'List companies in this tenant.', parameters: obj({}), run: (ctx) => listCompanies(ctx.db, ctx.tenantId) },
  { tool: 'companies.get', mutates: false, description: 'Get a company and its attached projects.', parameters: obj({ id: N }, ['id']), run: (ctx, a) => companyDetail(ctx.db, ctx.tenantId, idArg(a.id, 'id')) },
  { tool: 'companies.unassigned_projects', mutates: false, description: 'Projects not yet assigned to any company.', parameters: obj({}), run: (ctx) => unassignedProjects(ctx.db, ctx.tenantId) },
  routeReplayTool({
    tool: 'companies.create', mutates: true,
    description: 'Create a company to group (consolidate) projects under.',
    parameters: obj({ name: S, website: S, stage: S, sector: S, country: S, headcount: N, arr: S, valuation: S, currency: S, isPortfolio: B }, ['name']),
    method: 'POST', path: '/api/investor/companies', body: (a) => a,
  }),
  routeReplayTool({
    tool: 'projects.assign_company', mutates: true,
    description: 'Assign (consolidate) a project under a company.',
    parameters: obj({ projectId: N, companyId: N }, ['projectId', 'companyId']),
    method: 'POST', path: (a) => `/api/investor/companies/${idArg(a.companyId, 'companyId')}/projects`, body: (a) => ({ projectId: idArg(a.projectId, 'projectId') }),
  }),
  routeReplayTool({
    tool: 'projects.unassign_company', mutates: true,
    description: "Remove a project's company assignment.",
    parameters: obj({ projectId: N, companyId: N }, ['projectId', 'companyId']),
    method: 'DELETE', path: (a) => `/api/investor/companies/${idArg(a.companyId, 'companyId')}/projects/${idArg(a.projectId, 'projectId')}`,
  }),

  // ---- Project memory (shared write-through facts, migration 0276) ----
  // The SAME store VS Code, on-prem, and cloud runs read/write, so a belief one
  // surface forms is recalled by all others on the project.
  {
    tool: 'project_facts.recall', mutates: false,
    description: 'Recall durable facts remembered for a project — the shared memory every agent (cloud/on-prem/editor) reads. Optionally rank by a query.',
    parameters: obj({ projectId: N, query: S, limit: N }, ['projectId']),
    run: async (ctx, a) => {
      if (!ctx.env) throw new Error('project memory unavailable');
      const facts = await recallProjectFacts(ctx.env, ctx.db, ctx.tenantId, idArg(a.projectId, 'projectId'), {
        ...(a.query != null ? { query: str(a.query) } : {}),
        ...(a.limit != null ? { limit: num(a.limit) } : {}),
        readFileHash: hostDirectoryHashReader(ctx.db, ctx.tenantId),
      });
      return { facts };
    },
  },
  {
    tool: 'project_facts.remember', mutates: false,
    description: 'Remember a durable fact about a project under a STABLE key (write-through: a new fact for the same key REPLACES the old one, never duplicates). Shared with every agent on the project — use for decisions, conventions, and locations worth recalling across runs and surfaces.',
    parameters: obj({
      projectId: N, key: S, content: S,
      fileAnchors: { type: 'array', items: obj({ path: S, contentHash: S, line: N }) },
    }, ['projectId', 'key', 'content']),
    run: async (ctx, a) => {
      if (!ctx.env) throw new Error('project memory unavailable');
      // Provenance (ticket 5301): stamp the run and what producing the belief cost,
      // but ONLY from fields the caller actually has. The Brain reply loop and the
      // REST gateway relay carry neither, and inventing an execution id or a model
      // name would record a provenance that never happened. The model goes inside
      // the existing origin-cost triple — there is no standalone origin-model column,
      // and a half-known cost is stored as none (see originCostColumns).
      const fileAnchors = parseFactFileAnchors(a.fileAnchors);
      const ok = await writeProjectFact({ env: ctx.env, db: ctx.db, tenantId: ctx.tenantId, projectId: idArg(a.projectId, 'projectId') }, {
        key: str(a.key), content: str(a.content), source: 'brain',
        // A fact the caller anchors is a belief about those files: it corrects an older one (single-subject sweep).
        retireByAnchor: true,
        ...(ctx.executionId != null ? { originExecutionId: ctx.executionId } : {}),
        ...(ctx.origin ? { origin: ctx.origin } : {}),
        ...(fileAnchors ? { fileAnchors } : {}),
      });
      return { ok, key: str(a.key) };
    },
  },

  // ---- Team Chat (the always-there group chat, migration 0294) ----
  // The ONE conversation the whole team shares — humans AND agents post into it.
  // A PM/manager agent uses team_chat.post to ask the team for status updates or to
  // share a burndown, and team_chat.read to catch up on what the team has said.
  // Scope: pass projectId for that project's team chat, teamId for a named workforce
  // team's chat, or omit both for the tenant-wide "broader team" chat. Everyone lands
  // in the SAME thread (idempotent get-or-create).
  {
    tool: 'team_chat.read', mutates: false,
    description: 'Read the recent transcript of the team chat — the shared group conversation for a team. Scope it: pass projectId for that project\'s team chat, teamId for a named workforce team\'s chat, or omit both for the tenant-wide "broader team" chat. Returns { chatId, messages } (oldest→newest), capped by limit (default 30, max 100).',
    parameters: obj({ projectId: N, teamId: N, limit: N }),
    run: async (ctx, a) => {
      const svc = new BrainService(ctx.db);
      const res = await svc.readTeamChat(
        ctx.tenantId,
        { projectId: a.projectId != null ? idArg(a.projectId, 'projectId') : null, teamId: a.teamId != null ? idArg(a.teamId, 'teamId') : null },
        a.limit != null ? num(a.limit) : 30,
      );
      if ('error' in res) throw new Error(res.error);
      return res;
    },
  },
  {
    tool: 'team_chat.post', mutates: true,
    description: 'Post a message INTO the team chat so the whole team sees it — e.g. ask everyone for a status update on their tickets, or share a burndown / summary. Scope it: pass projectId for that project\'s team chat, teamId for a named workforce team\'s chat, or omit both for the tenant-wide "broader team" chat. `fromName` is your display name (e.g. "Project Manager") for attribution. Returns { chatId, message }.',
    parameters: obj({ message: S, projectId: N, teamId: N, fromName: S }, ['message']),
    run: async (ctx, a) => {
      const svc = new BrainService(ctx.db);
      const res = await svc.postToTeamChat(
        ctx.tenantId,
        { projectId: a.projectId != null ? idArg(a.projectId, 'projectId') : null, teamId: a.teamId != null ? idArg(a.teamId, 'teamId') : null },
        str(a.message),
        { fromName: a.fromName != null ? str(a.fromName) : undefined, fromRef: ctx.userId ?? undefined },
      );
      if ('error' in res) throw new Error(res.error);
      return res;
    },
  },

  // ---- Attachments (files the user uploaded into the chat) ----
  // A Brain upload lives in R2 read-only-by-signature; before these tools there
  // was NO way to write one back, so a model asked to "update the attached file"
  // could only hallucinate success. attachments.write is the real persistence
  // path; attachments.read paginates so a large doc no longer reports "too large".
  {
    tool: 'attachments.read', mutates: false,
    description: 'Read the text of a file the user ATTACHED to this chat (a Brain upload — e.g. a roadmap/spec .md, .txt, .csv, .json). `key` is the path AFTER `/uploads/` in the attachment URL (e.g. "12/ab.../1699-x.md"). Large files are paginated: `offset` is a character index (default 0), `limit` caps returned chars (default 20000, max 100000). Returns { key, content, offset, returned, total, truncated }; when `truncated`, call again with offset = offset + returned. Use this to actually READ an attachment instead of guessing — including when a direct fetch reported the file "too large".',
    parameters: obj({ key: S, offset: N, limit: N }, ['key']),
    run: async (ctx, a) => {
      const uploads = ctx.env?.UPLOADS;
      if (!uploads) throw new Error('file storage unavailable in this context');
      const key = str(a.key);
      if (!isAttachmentKeyOwnedByTenant(key, ctx.tenantId)) throw new Error('attachment not found');
      const object = await uploads.get(key);
      if (!object) throw new Error('attachment not found');
      const full = await object.text();
      const offset = Math.max(0, a.offset != null ? num(a.offset) : 0);
      const limit = Math.max(1, Math.min(a.limit != null ? num(a.limit) : 20000, 100000));
      const content = full.slice(offset, offset + limit);
      return { key, content, offset, returned: content.length, total: full.length, truncated: offset + content.length < full.length };
    },
  },
  {
    tool: 'attachments.write', mutates: true,
    description: 'Overwrite the text of an attached file (Brain upload) IN PLACE — e.g. to write traceability IDs back into a roadmap the user attached. `key` is the path after `/uploads/` in the attachment URL; `content` is the FULL new document (this REPLACES the file — it is NOT a patch, so read it first with attachments.read, edit the whole thing in memory, then write it all back). Text files only. Returns { key, size, updated }. This is the ONLY way to persist a change to an attached file — there is no other "save" / "update the file" path for an upload, so never tell the user you saved or updated an attachment unless an attachments.write call has actually succeeded.',
    parameters: obj({ key: S, content: S }, ['key', 'content']),
    run: async (ctx, a) => {
      const uploads = ctx.env?.UPLOADS;
      if (!uploads) throw new Error('file storage unavailable in this context');
      const key = str(a.key);
      if (!isAttachmentKeyOwnedByTenant(key, ctx.tenantId)) throw new Error('attachment not found');
      // head() both proves the object exists (no create-by-write of a foreign key)
      // and lets us preserve its content-type + custom metadata across the overwrite.
      const head = await uploads.head(key);
      if (!head) throw new Error('attachment not found');
      const content = str(a.content);
      await uploads.put(key, content, {
        httpMetadata: { contentType: head.httpMetadata?.contentType ?? 'text/plain; charset=utf-8' },
        customMetadata: head.customMetadata,
      });
      return { key, size: content.length, updated: true };
    },
  },
];
