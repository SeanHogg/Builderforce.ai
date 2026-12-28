import { projectsTools as definitions } from '@builderforce/agent-tools/builtin/definitions';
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
import { num, str } from '../builtinToolSchema';
import { type BuiltinTool } from '../builtinToolContext';
import { idArg } from '../builtinToolIds';
import { isAttachmentKeyOwnedByTenant } from '../../assets/tenantAssetStore';
import { routeReplayTool } from './toolFactories';
import { compactRow, listEnvelope, PROJECT_LIST_FIELDS } from './shared';

export const PROJECTS_TOOLS: BuiltinTool[] = [
  // ---- Projects ----
  {
    ...definitions['projects.list'],
    run: async (ctx, a) => {
      const rows = (await ctx.projects.listProjects(ctx.tenantId)).map((p) => compactRow(p.toPlain() as unknown as Record<string, unknown>, PROJECT_LIST_FIELDS, 'description'));
      return listEnvelope('projects', rows, clampLimit(a.limit));
    },
  },
  { ...definitions['projects.get'], run: (ctx, a) => ctx.projects.getProject(idArg(a.id, 'id'), ctx.tenantId).then((p) => p.toPlain()) },
  {
    ...definitions['projects.create'],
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
    ...definitions['projects.update'],
    run: (ctx, a) => ctx.projects.updateProject(idArg(a.id, 'id'), {
      name: a.name != null ? str(a.name) : undefined,
      description: a.description != null ? str(a.description) : undefined,
      status: a.status != null ? (str(a.status) as ProjectStatus) : undefined,
      modality: a.modality != null ? str(a.modality) : undefined,
    }, ctx.tenantId).then((p) => p.toPlain()),
  },
  { ...definitions['projects.delete'], run: (ctx, a) => ctx.projects.deleteProject(idArg(a.id, 'id'), ctx.tenantId).then(() => ({ deleted: idArg(a.id, 'id') })) },

  // ---- Companies (investor pack) — consolidate projects under a company ----
  { ...definitions['companies.list'], run: (ctx) => listCompanies(ctx.db, ctx.tenantId) },
  { ...definitions['companies.get'], run: (ctx, a) => companyDetail(ctx.db, ctx.tenantId, idArg(a.id, 'id')) },
  { ...definitions['companies.unassigned_projects'], run: (ctx) => unassignedProjects(ctx.db, ctx.tenantId) },
  routeReplayTool({
    ...definitions['companies.create'],
    method: 'POST', path: '/api/investor/companies', body: (a) => a,
  }),
  routeReplayTool({
    ...definitions['projects.assign_company'],
    method: 'POST', path: (a) => `/api/investor/companies/${idArg(a.companyId, 'companyId')}/projects`, body: (a) => ({ projectId: idArg(a.projectId, 'projectId') }),
  }),
  routeReplayTool({
    ...definitions['projects.unassign_company'],
    method: 'DELETE', path: (a) => `/api/investor/companies/${idArg(a.companyId, 'companyId')}/projects/${idArg(a.projectId, 'projectId')}`,
  }),

  // ---- Project memory (shared write-through facts, migration 0276) ----
  // The SAME store VS Code, on-prem, and cloud runs read/write, so a belief one
  // surface forms is recalled by all others on the project.
  {
    ...definitions['project_facts.recall'],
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
    ...definitions['project_facts.remember'],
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
    ...definitions['team_chat.read'],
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
    ...definitions['team_chat.post'],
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
    ...definitions['attachments.read'],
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
    ...definitions['attachments.write'],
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
