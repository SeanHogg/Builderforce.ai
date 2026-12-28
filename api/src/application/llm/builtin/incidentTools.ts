import { incidentTools as definitions } from '@builderforce/agent-tools/builtin/definitions';
/**
 * incident built-in tools — the `incident` slice of the platform CATALOG, extracted verbatim from
 * `builtinMcpService.ts` (order preserved; the composer spreads it in place).
 */

import { reportedFallback } from '../../observability/caughtErrorReporter';
import { resolveSegment } from '../../../infrastructure/auth/segmentResolver';
import { resolveIncidentVoice } from '../../incident/incidentVoice';
import { IncidentService, type IncidentSeverity, type IncidentStatus } from '../../incident/IncidentService';
import { OnCallService } from '../../incident/OnCallService';
import { EscalationService } from '../../incident/EscalationService';
import { recallSops } from '../../knowledge/recallSops';
import { publishKnowledgeDoc } from '../../knowledge/publishKnowledgeDoc';
import { num, str, type Json } from '../builtinToolSchema';
import { type BuiltinTool } from '../builtinToolContext';
import { idArg } from '../builtinToolIds';

export const INCIDENT_TOOLS: BuiltinTool[] = [
  // ---- Incident Manager (help-desk triage, on-call paging & escalation) ----
  {
    ...definitions['incidents.open'],
    run: (ctx, a) => new IncidentService(ctx.db, ctx.env).openIncident(ctx.tenantId, {
      title: str(a.title),
      description: a.description != null ? str(a.description) : null,
      severity: a.severity != null ? (str(a.severity) as IncidentSeverity) : undefined,
      source: a.source != null ? str(a.source) : 'agent',
      affectedSystem: a.affectedSystem != null ? str(a.affectedSystem) : null,
      externalRef: a.externalRef != null ? str(a.externalRef) : null,
      externalUrl: a.externalUrl != null ? str(a.externalUrl) : null,
      openWarRoom: a.openWarRoom === true,
      actorRef: 'agent',
    }),
  },
  {
    ...definitions['incidents.classify'],
    run: async (ctx, a) => { await new IncidentService(ctx.db).classify(ctx.tenantId, str(a.incidentId), str(a.system), 'agent'); return { ok: true }; },
  },
  {
    ...definitions['incidents.update'],
    run: async (ctx, a) => {
      await new IncidentService(ctx.db, ctx.env).updateIncident(ctx.tenantId, str(a.incidentId), {
        severity: a.severity != null ? (str(a.severity) as IncidentSeverity) : undefined,
        status: a.status != null ? (str(a.status) as IncidentStatus) : undefined,
        impact: a.impact != null ? str(a.impact) : undefined,
        rootCause: a.rootCause != null ? str(a.rootCause) : undefined,
        actorRef: 'agent',
      });
      return { ok: true };
    },
  },
  {
    ...definitions['incidents.add_note'],
    run: async (ctx, a) => {
      const incidentId = str(a.incidentId);
      const actorRef = await resolveIncidentVoice(ctx.db, { tenantId: ctx.tenantId, incidentId, actingLabel: 'agent' });
      await new IncidentService(ctx.db).addEvent(ctx.tenantId, incidentId, { kind: 'note', actorRef, message: str(a.message) });
      return { ok: true };
    },
  },
  { ...definitions['incidents.list'], run: (ctx, a) => new IncidentService(ctx.db).listIncidents(ctx.tenantId, { activeOnly: a.activeOnly === true }) },
  { ...definitions['incidents.get'], run: (ctx, a) => new IncidentService(ctx.db).getIncident(ctx.tenantId, str(a.incidentId)) },
  {
    ...definitions['oncall.page'],
    run: async (ctx, a) => {
      if (!ctx.env) throw new Error('paging requires the worker environment');
      await new EscalationService(ctx.db).pageInitial(ctx.env, ctx.tenantId, str(a.incidentId));
      return { paged: true };
    },
  },
  { ...definitions['oncall.list'], run: (ctx) => new OnCallService(ctx.db).listRotations(ctx.tenantId) },
  {
    ...definitions['incidents.postmortem'],
    run: async (ctx, a) => {
      const actionItems = Array.isArray(a.actionItems)
        ? (a.actionItems as Json[]).map((g) => ({ title: str(g.title), detail: g.detail != null ? str(g.detail) : null })).filter((g) => g.title)
        : [];
      const res = await new IncidentService(ctx.db).publishPostmortem(ctx.tenantId, str(a.incidentId), {
        summary: a.summary != null ? str(a.summary) : null,
        rootCause: a.rootCause != null ? str(a.rootCause) : null,
        impact: a.impact != null ? str(a.impact) : null,
        contributingFactors: a.contributingFactors != null ? str(a.contributingFactors) : null,
        resolution: a.resolution != null ? str(a.resolution) : null,
        whatWentWell: a.whatWentWell != null ? str(a.whatWentWell) : null,
        whatWentWrong: a.whatWentWrong != null ? str(a.whatWentWrong) : null,
        actionItems,
        docType: a.docType != null ? (str(a.docType) as 'postmortem' | 'known_error') : undefined,
        actorRef: 'agent',
      }, ctx.env);
      return res;
    },
  },
  {
    // Renamed from `knowledge.search` (CIX-G017): this searches SOPs/docs, NOT code. The old name still resolves via `toolAliases`.
    ...definitions['docs.search'],
    run: (ctx, a) => {
      const docTypes = a.includePostmortems === false
        ? ['sop', 'process']
        : ['sop', 'process', 'doc', 'postmortem', 'known_error'];
      return recallSops(ctx.db, ctx.tenantId, str(a.query), a.topK != null ? num(a.topK) : 5, docTypes);
    },
  },
  {
    ...definitions['knowledge.create'],
    run: async (ctx, a) => {
      const title = str(a.title).trim();
      const content = str(a.content).trim();
      if (!title) throw new Error('title is required');
      if (!content) throw new Error('content is required');
      // postmortem is deliberately excluded here — it must ride incidents.postmortem so
      // it back-links the incident and files the action items.
      const allowed = ['sop', 'process', 'doc', 'known_error'];
      const docType = a.docType != null && allowed.includes(str(a.docType)) ? str(a.docType) : 'doc';
      if (a.projectId != null) await ctx.projects.getProject(idArg(a.projectId, 'projectId'), ctx.tenantId); // tenant-ownership guard
      const segmentId = await resolveSegment(ctx.db, ctx.tenantId).catch(reportedFallback(null, { source: 'application/llm/builtin/incidentTools.ts', operation: 'resolveSegment' }));
      const tags = Array.isArray(a.tags) ? (a.tags as unknown[]).map((t) => str(t)).filter(Boolean) : undefined;
      const { id } = await publishKnowledgeDoc(ctx.db, ctx.env, {
        tenantId: ctx.tenantId, segmentId, projectId: a.projectId != null ? idArg(a.projectId, 'projectId') : null,
        docType, title, content, summary: a.summary != null ? str(a.summary) : null, tags, createdBy: ctx.userId ?? null,
      });
      return { id, docType, title };
    },
  },
];
