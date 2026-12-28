import { named } from './named.js';
import { B, N, obj, S } from '../builtinToolSchema.js';

export const incidentTools = named({
  'incidents.open': {
    description: 'Open a new incident (Incident Manager agent). Mints a bridged INCIDENT board ticket + an incident record. severity: sev1 (most severe) … sev4. Pass affectedSystem once you have worked out which system the issue pertains to (or use incidents.classify later). Set openWarRoom to start the on-call war-room chat. Returns { incidentId, boardTaskId, warRoomChatId, created }.',
    parameters: obj({
      title: S, description: S,
      severity: { type: 'string', enum: ['sev1', 'sev2', 'sev3', 'sev4'] },
      source: S, affectedSystem: S, externalRef: S, externalUrl: S, openWarRoom: B,
    }, ['title']),
    mutates: true,
  },
  'incidents.classify': {
    description: 'Record which SYSTEM an incident pertains to, once you have analysed the ticket (e.g. "Payments", "Authentication", "Database"). Updates the incident + its board ticket. Params: incidentId, system.',
    parameters: obj({ incidentId: S, system: S }, ['incidentId', 'system']),
    mutates: true,
  },
  'incidents.update': {
    description: 'Update an incident: severity (sev1..sev4), status (open|acknowledged|mitigated|resolved), impact, rootCause. Acknowledging or mitigating an incident STOPS further escalation pages. Resolving it stamps the MTTR resolve time and closes the board ticket lifecycle.',
    parameters: obj({
      incidentId: S,
      severity: { type: 'string', enum: ['sev1', 'sev2', 'sev3', 'sev4'] },
      status: { type: 'string', enum: ['open', 'acknowledged', 'mitigated', 'resolved'] },
      impact: S, rootCause: S,
    }, ['incidentId']),
    mutates: true,
  },
  'incidents.add_note': {
    description: 'Post an update onto the incident timeline / war-room feed (what you are seeing, what you are doing). Params: incidentId, message.',
    parameters: obj({ incidentId: S, message: S }, ['incidentId', 'message']),
    mutates: true,
  },
  'incidents.list': {
    description: 'List incidents in the workspace, newest first. Pass activeOnly:true to exclude resolved ones.',
    parameters: obj({ activeOnly: B }),
    mutates: false,
  },
  'incidents.get': {
    description: 'Get one incident + its timeline (the war-room detail). Params: incidentId.',
    parameters: obj({ incidentId: S }, ['incidentId']),
    mutates: false,
  },
  'oncall.page': {
    description: 'Page the on-call list for an incident right now via the matching escalation policy (Teams / Slack / email). Use after opening an incident to notify whoever is on call. Params: incidentId.',
    parameters: obj({ incidentId: S }, ['incidentId']),
    mutates: true,
  },
  'oncall.list': {
    description: 'List on-call rotations and who is currently on call for each.',
    parameters: obj({}),
    mutates: false,
  },
  'incidents.postmortem': {
    description: 'Publish a post-incident review (RCA / lessons-learned) for a RESOLVED incident. Authors a first-class, versioned Knowledge article (docType "postmortem", or "known_error" for a documented known error + workaround), files each action item as a linked remediation task, and back-links the incident. Also feeds the learning into Evermind so the workforce stops repeating the cause. Do this once the incident is resolved and you understand the root cause. Params: incidentId (required), summary, rootCause, impact, contributingFactors, resolution, whatWentWell, whatWentWrong, actionItems[{title,detail}], docType.',
    parameters: obj({
      incidentId: S, summary: S, rootCause: S, impact: S, contributingFactors: S, resolution: S, whatWentWell: S, whatWentWrong: S,
      docType: { type: 'string', enum: ['postmortem', 'known_error'] },
      actionItems: { type: 'array', items: obj({ title: S, detail: S }, ['title']) },
    }, ['incidentId']),
    mutates: true,
  },
  'docs.search': {
    description: 'Search the workspace Knowledge base (published docs) for the most relevant articles — SOPs, processes, and especially prior incident RCAs / known-errors. Use this DURING triage to find how a similar issue was handled before, so a recurring incident is resolved fast instead of from scratch. Returns ranked { id, title, docType, excerpt }[]. Params: query (required), topK (default 5), includePostmortems (default true).',
    parameters: obj({ query: S, topK: N, includePostmortems: B }, ['query']),
    mutates: false,
  },
  'knowledge.create': {
    description: 'Author + PUBLISH a standalone Knowledge article (SOP / process / doc / known-error) so it is first-class, versioned, searchable, and read-acknowledgeable. Use this to write a runbook, standard-operating-procedure, or known-error entry directly — NOT for incident RCAs (use incidents.postmortem, which back-links the incident). Params: title + content required; docType (sop|process|doc|known_error, default doc); optional summary, projectId, tags[].',
    parameters: obj({ title: S, content: S, docType: S, summary: S, projectId: N, tags: { type: 'array', items: S } }, ['title', 'content']),
    mutates: true,
  },
});
