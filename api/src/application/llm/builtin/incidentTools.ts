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
import { B, N, num, obj, S, str, type Json } from '../builtinToolSchema';
import { type BuiltinTool } from '../builtinToolContext';
import { idArg } from '../builtinToolIds';

export const INCIDENT_TOOLS: BuiltinTool[] = [
  // ---- Incident Manager (help-desk triage, on-call paging & escalation) ----
  {
    tool: 'incidents.open', mutates: true,
    description: 'Open a new incident (Incident Manager agent). Mints a bridged INCIDENT board ticket + an incident record. severity: sev1 (most severe) … sev4. Pass affectedSystem once you have worked out which system the issue pertains to (or use incidents.classify later). Set openWarRoom to start the on-call war-room chat. Returns { incidentId, boardTaskId, warRoomChatId, created }.',
    parameters: obj({
      title: S, description: S,
      severity: { type: 'string', enum: ['sev1', 'sev2', 'sev3', 'sev4'] },
      source: S, affectedSystem: S, externalRef: S, externalUrl: S, openWarRoom: B,
    }, ['title']),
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
    tool: 'incidents.classify', mutates: true,
    description: 'Record which SYSTEM an incident pertains to, once you have analysed the ticket (e.g. "Payments", "Authentication", "Database"). Updates the incident + its board ticket. Params: incidentId, system.',
    parameters: obj({ incidentId: S, system: S }, ['incidentId', 'system']),
    run: async (ctx, a) => { await new IncidentService(ctx.db).classify(ctx.tenantId, str(a.incidentId), str(a.system), 'agent'); return { ok: true }; },
  },
  {
    tool: 'incidents.update', mutates: true,
    description: 'Update an incident: severity (sev1..sev4), status (open|acknowledged|mitigated|resolved), impact, rootCause. Acknowledging or mitigating an incident STOPS further escalation pages. Resolving it stamps the MTTR resolve time and closes the board ticket lifecycle.',
    parameters: obj({
      incidentId: S,
      severity: { type: 'string', enum: ['sev1', 'sev2', 'sev3', 'sev4'] },
      status: { type: 'string', enum: ['open', 'acknowledged', 'mitigated', 'resolved'] },
      impact: S, rootCause: S,
    }, ['incidentId']),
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
    tool: 'incidents.add_note', mutates: true,
    description: 'Post an update onto the incident timeline / war-room feed (what you are seeing, what you are doing). Params: incidentId, message.',
    parameters: obj({ incidentId: S, message: S }, ['incidentId', 'message']),
    run: async (ctx, a) => {
      const incidentId = str(a.incidentId);
      const actorRef = await resolveIncidentVoice(ctx.db, { tenantId: ctx.tenantId, incidentId, actingLabel: 'agent' });
      await new IncidentService(ctx.db).addEvent(ctx.tenantId, incidentId, { kind: 'note', actorRef, message: str(a.message) });
      return { ok: true };
    },
  },
  { tool: 'incidents.list', mutates: false, description: 'List incidents in the workspace, newest first. Pass activeOnly:true to exclude resolved ones.', parameters: obj({ activeOnly: B }), run: (ctx, a) => new IncidentService(ctx.db).listIncidents(ctx.tenantId, { activeOnly: a.activeOnly === true }) },
  { tool: 'incidents.get', mutates: false, description: 'Get one incident + its timeline (the war-room detail). Params: incidentId.', parameters: obj({ incidentId: S }, ['incidentId']), run: (ctx, a) => new IncidentService(ctx.db).getIncident(ctx.tenantId, str(a.incidentId)) },
  {
    tool: 'oncall.page', mutates: true,
    description: 'Page the on-call list for an incident right now via the matching escalation policy (Teams / Slack / email). Use after opening an incident to notify whoever is on call. Params: incidentId.',
    parameters: obj({ incidentId: S }, ['incidentId']),
    run: async (ctx, a) => {
      if (!ctx.env) throw new Error('paging requires the worker environment');
      await new EscalationService(ctx.db).pageInitial(ctx.env, ctx.tenantId, str(a.incidentId));
      return { paged: true };
    },
  },
  { tool: 'oncall.list', mutates: false, description: 'List on-call rotations and who is currently on call for each.', parameters: obj({}), run: (ctx) => new OnCallService(ctx.db).listRotations(ctx.tenantId) },
  {
    tool: 'incidents.postmortem', mutates: true,
    description: 'Publish a post-incident review (RCA / lessons-learned) for a RESOLVED incident. Authors a first-class, versioned Knowledge article (docType "postmortem", or "known_error" for a documented known error + workaround), files each action item as a linked remediation task, and back-links the incident. Also feeds the learning into Evermind so the workforce stops repeating the cause. Do this once the incident is resolved and you understand the root cause. Params: incidentId (required), summary, rootCause, impact, contributingFactors, resolution, whatWentWell, whatWentWrong, actionItems[{title,detail}], docType.',
    parameters: obj({
      incidentId: S, summary: S, rootCause: S, impact: S, contributingFactors: S, resolution: S, whatWentWell: S, whatWentWrong: S,
      docType: { type: 'string', enum: ['postmortem', 'known_error'] },
      actionItems: { type: 'array', items: obj({ title: S, detail: S }, ['title']) },
    }, ['incidentId']),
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
    tool: 'docs.search', mutates: false,
    description: 'Search the workspace Knowledge base (published docs) for the most relevant articles — SOPs, processes, and especially prior incident RCAs / known-errors. Use this DURING triage to find how a similar issue was handled before, so a recurring incident is resolved fast instead of from scratch. Returns ranked { id, title, docType, excerpt }[]. Params: query (required), topK (default 5), includePostmortems (default true).',
    parameters: obj({ query: S, topK: N, includePostmortems: B }, ['query']),
    run: (ctx, a) => {
      const docTypes = a.includePostmortems === false
        ? ['sop', 'process']
        : ['sop', 'process', 'doc', 'postmortem', 'known_error'];
      return recallSops(ctx.db, ctx.tenantId, str(a.query), a.topK != null ? num(a.topK) : 5, docTypes);
    },
  },
  {
    tool: 'knowledge.create', mutates: true,
    description: 'Author + PUBLISH a standalone Knowledge article (SOP / process / doc / known-error) so it is first-class, versioned, searchable, and read-acknowledgeable. Use this to write a runbook, standard-operating-procedure, or known-error entry directly — NOT for incident RCAs (use incidents.postmortem, which back-links the incident). Params: title + content required; docType (sop|process|doc|known_error, default doc); optional summary, projectId, tags[].',
    parameters: obj({ title: S, content: S, docType: S, summary: S, projectId: N, tags: { type: 'array', items: S } }, ['title', 'content']),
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
