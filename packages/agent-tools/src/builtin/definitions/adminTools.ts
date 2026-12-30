import { named } from './named.js';
import { B, N, obj, S } from '../builtinToolSchema.js';

export const adminTools = named({
  'connectors.actions': {
    description: 'Every connected integration this tenant can call, with each action key and its parameters — the connector/action keys a workflow integration step must use (e.g. connector "twilio", action "send_sms").',
    parameters: obj({}),
    mutates: false,
  },
  'workflows.create': {
    description: 'Create a workflow definition.',
    parameters: obj({ name: S, description: S, projectId: N }, ['name']),
    mutates: true,
  },
  'workflows.update': {
    description: 'Update a workflow definition (name/description/project).',
    parameters: obj({ id: S, name: S, description: S, projectId: N }, ['id']),
    mutates: true,
  },
  'workflows.remove': {
    description: 'Delete a workflow definition.',
    parameters: obj({ id: S }, ['id']),
    mutates: true,
  },
  'workflows.run': {
    description: 'Run a workflow on a target. runtime is "host" (pass agentHostId) or "cloud" (pass cloudAgentRef).',
    parameters: obj({ id: S, runtime: { type: 'string', enum: ['host', 'cloud'] }, agentHostId: N, cloudAgentRef: S }, ['id', 'runtime']),
    mutates: true,
  },
  'workflows.import_yaml': {
    description: 'Create a workflow from a YAML/JSON document.',
    parameters: obj({ name: S, yaml: S }, ['name', 'yaml']),
    mutates: true,
  },
  'workflows.runs': {
    description: 'Run history for a workflow definition.',
    parameters: obj({ id: S }, ['id']),
    mutates: false,
  },
  'workflows.run_targets': {
    description: 'Available run targets (agent hosts + cloud agents).',
    parameters: obj({}),
    mutates: false,
  },
  'workflows.triggers': {
    description: 'Trigger activation state (webhook/schedule/rss/email) for a workflow.',
    parameters: obj({ id: S }, ['id']),
    mutates: false,
  },
  'workflow_runs.graph': {
    description: 'Get a workflow run’s node/edge graph for visualization.',
    parameters: obj({ id: S }, ['id']),
    mutates: false,
  },
  'brain.summarize': {
    description: 'Summarize a Brain chat and store the summary.',
    parameters: obj({ chatId: N }, ['chatId']),
    mutates: true,
  },
  'llm.usage': {
    description: 'Token usage stats for the workspace.',
    parameters: obj({}),
    mutates: false,
  },
  'llm.health': {
    description: 'Model availability rollup (counts by vendor + keyBound/available, plus any models on cooldown). Pass verbose:true for the full per-model free/pro arrays.',
    parameters: obj({ verbose: B }),
    mutates: false,
  },
  'llm.models': {
    description: 'Models available for the workspace plan: plan flags + a vendor/availability rollup of the pool. Pass verbose:true for the full per-model data array.',
    parameters: obj({ verbose: B }),
    mutates: false,
  },
  'dashboard.usage': {
    description: 'Token + cost usage split by source (cloud/on-prem/web), and by user/team/repo/project.',
    parameters: obj({ window: { type: 'string', enum: ['today', 'week', 'month'] } }),
    mutates: false,
  },
  'dashboards.metrics': {
    description: 'List the whitelisted metric keys a dashboard widget can chart.',
    parameters: obj({}),
    mutates: false,
  },
  'dashboards.data': {
    description: 'Resolve every widget on a dashboard to its current value.',
    parameters: obj({ dashboardId: N }, ['dashboardId']),
    mutates: false,
  },
  'dashboards.query': {
    description: 'Ask a natural-language question; it is mapped deterministically to one whitelisted metric and answered.',
    parameters: obj({ question: S }, ['question']),
    mutates: false,
  },
  'provider_keys.remove': {
    description: 'Remove a stored provider key.',
    parameters: obj({ provider: { type: 'string', enum: ['anthropic'] } }, ['provider']),
    mutates: true,
  },
  'pmo.tree': {
    description: 'The portfolio structure: portfolios ▸ initiatives ▸ linked projects (+ initiative dependency edges).',
    parameters: obj({}),
    mutates: false,
  },
  'pmo.rollup': {
    description: 'Composed rollup (delivery + cost + DORA + OKR progress + per-portfolio / per-initiative breakdown) for one scope. kind="workspace" is the whole org (ignores id, returns byPortfolio + byInitiative); kind="portfolio"|"initiative"|"project" needs that id.',
    parameters: obj({ kind: { type: 'string', enum: ['workspace', 'portfolio', 'initiative', 'project'] }, id: S }, ['kind']),
    mutates: false,
  },
  'pmo.link_project': {
    description: 'Link a project to a PMO initiative so its cost + delivery roll up under that initiative (pass initiativeId=null to UNLINK). This is the Structure-tab "link a project" action.',
    parameters: obj({ projectId: N, initiativeId: { type: ['string', 'null'] } }, ['projectId']),
    mutates: true,
  },
  'pmo.add_dependency': {
    description: 'Add an initiative dependency edge: fromInitiativeId BLOCKS toInitiativeId (feeds the critical path). Rejected if it would create a cycle.',
    parameters: obj({ fromInitiativeId: S, toInitiativeId: S }, ['fromInitiativeId', 'toInitiativeId']),
    mutates: true,
  },
  'pmo.remove_dependency': {
    description: 'Remove an initiative dependency edge by its id.',
    parameters: obj({ id: S }, ['id']),
    mutates: true,
  },
  'governance_soc2.seed': {
    description: 'Seed the SOC 2 control set.',
    parameters: obj({}),
    mutates: true,
  },
  'decks.list_templates': {
    description: 'List available deck templates (built-in board + CFO decks, plus any uploaded custom .pptx templates).',
    parameters: obj({}),
    mutates: false,
  },
  'decks.generate': {
    description: 'Generate a Builderforce-branded board deck (PowerPoint) from this workspace\'s real data and return a download link. templateId picks the board deck (default) or CFO/DevFinOps deck; quarter is e.g. "2026-Q2".',
    parameters: obj({ templateId: S, quarter: S, prompt: S }),
    mutates: true,
  },
  'decks.fill_template': {
    description: 'Fill an UPLOADED custom .pptx template (templateId from decks.list_templates where fillable=true) IN PLACE with this workspace\'s data, preserving the original design.',
    parameters: obj({ templateId: S, quarter: S }, ['templateId']),
    mutates: true,
  },
  'decks.promote_template': {
    description: 'Promote an uploaded .pptx (pass its storage key as sourceKey) into a reusable custom deck template.',
    parameters: obj({ name: S, description: S, sourceKey: S }, ['name', 'sourceKey']),
    mutates: true,
  },
  'board_data.import_datasets': {
    description: 'List the record kinds that can be BULK-IMPORTED (the board-deck datasets) and their column specs: { kinds: [{ key, columns: [{ name, type, required, example? }] }] }.',
    parameters: obj({}),
    mutates: false,
  },
  'board_data.import': {
    description: 'Bulk-import rows into a record kind (e.g. headcount-events, rd-financials, support-tickets). `rows` is an array of objects whose keys match the kind columns (call board_data.import_datasets for the spec). Pass dryRun:true to validate without writing.',
    parameters: obj({ dataset: S, rows: { type: 'array', items: { type: 'object' } }, dryRun: { type: 'boolean' } }, ['dataset', 'rows']),
    mutates: true,
  },
  'my_sessions.list': {
    description: 'List the current user’s active sessions.',
    parameters: obj({}),
    mutates: false,
  },
  'my_sessions.revoke': {
    description: 'Revoke one of my sessions.',
    parameters: obj({ sessionId: S }, ['sessionId']),
    mutates: true,
  },
  'my_sessions.revoke_others': {
    description: 'Revoke all of my other sessions.',
    parameters: obj({}),
    mutates: true,
  },
  'security.list_users': {
    description: 'List workspace members and their session/token counts.',
    parameters: obj({}),
    mutates: false,
  },
  'security.get_user': {
    description: 'Get a member’s active sessions.',
    parameters: obj({ userId: S }, ['userId']),
    mutates: false,
  },
  'security.revoke_all_sessions': {
    description: 'Log a member out of all sessions.',
    parameters: obj({ userId: S }, ['userId']),
    mutates: true,
  },
  'api_keys.list': {
    description: 'List the workspace’s gateway API keys (bfk_*).',
    parameters: obj({}),
    mutates: false,
  },
  'api_keys.mint': {
    description: 'Mint a new gateway API key. The raw key is returned once — show it carefully.',
    parameters: obj({ name: S, allowedOrigins: { type: 'array', items: S } }, ['name']),
    mutates: true,
  },
  'api_keys.revoke': {
    description: 'Revoke a gateway API key.',
    parameters: obj({ keyId: S }, ['keyId']),
    mutates: true,
  },
  'marketplace.publish_ticket': {
    description: 'Publish a work item (a board ticket — e.g. a Product brief or a Design gig authored by the Product Manager / Designer agent) to the Gig Marketplace so freelancers can estimate, bid, and be hired. The scope (title/description → requirements) is derived from the ticket, so you can publish with just a ticketId. Optional: postingType (project_bid|design|fte), engagementType (fixed_bid|hourly|fte), a requirements override, discipline + specialty, experienceLevel (entry|intermediate|expert), projectLength (lt_1_month|1_3_months|3_6_months|gt_6_months|ongoing), visibility (public|private), and the money — rateMinCents/rateMaxCents for hourly work (a per-hour band) or budgetTotalCents for fixed-price work (a whole-job total); a total on hourly work is refused. Returns { jobId }.',
    parameters: obj({ ticketId: N, postingType: S, engagementType: S, requirements: S, discipline: S, specialty: S, experienceLevel: S, projectLength: S, rateMinCents: N, rateMaxCents: N, budgetTotalCents: N, visibility: S }, ['ticketId']),
    mutates: true,
  },
  'marketplace.unpublish_ticket': {
    description: 'Remove a ticket’s gig from the Marketplace (closes its open posting and clears the hireable flag).',
    parameters: obj({ ticketId: N }, ['ticketId']),
    mutates: true,
  },
  'jobs.create': {
    description: 'Create a Marketplace job posting directly (not tied to a board ticket) — e.g. an FTE Job Posting (postingType:"fte") candidates interview for, or a standalone gig. For a gig derived from an existing work item, prefer marketplace.publish_ticket. requirements = the acceptance criteria a proposal is AI-evaluated against. Money follows the SHAPE: hourly work takes rateMinCents/rateMaxCents (a per-hour band), fixed-price work takes budgetTotalCents (a whole-job total) — sending a total on hourly work is refused. specialty is a sub-category of discipline. Passing sourceTicketId creates or REOPENS that ticket’s one posting rather than minting a second (same service as marketplace.publish_ticket).',
    parameters: obj({ title: S, description: S, requirements: S, discipline: S, specialty: S, skills: { type: 'array', items: S }, postingType: S, engagementType: S, experienceLevel: S, projectLength: S, projectId: N, rateMinCents: N, rateMaxCents: N, budgetTotalCents: N, sourceTicketId: N, visibility: S }, ['title']),
    mutates: true,
  },
  'jobs.list_mine': {
    description: 'List the Marketplace job postings this workspace created (with proposal counts).',
    parameters: obj({}),
    mutates: false,
  },
  'jobs.proposals': {
    description: 'List the bids/proposals submitted on one of this workspace’s job postings.',
    parameters: obj({ jobId: S }, ['jobId']),
    mutates: false,
  },
  'proposals.evaluate': {
    description: 'Use AI to evaluate a submitted bid against the posting’s requirements (LLM-as-judge — grounded/faithfulness + relevance scoring), so you can compare bids objectively before shortlisting or hiring. Caches a 0..100 overall on the proposal and returns the full scores.',
    parameters: obj({ proposalId: S }, ['proposalId']),
    mutates: true,
  },
  'proposals.shortlist': {
    description: 'Shortlist a candidate’s bid (moves it to the shortlisted stage and notifies them).',
    parameters: obj({ proposalId: S }, ['proposalId']),
    mutates: true,
  },
  'proposals.decline': {
    description: 'Decline a bid/candidate with an optional courteous message (e.g. "we appreciate your time, but you weren’t selected this time"). The reason is sent to the candidate.',
    parameters: obj({ proposalId: S, reason: S }, ['proposalId']),
    mutates: true,
  },
  'meetings.schedule': {
    description: 'Schedule a meeting — including a REVIEW (go over a gig worker’s effort/estimate/understanding before accepting a bid) or an INTERVIEW (for an FTE Job Posting candidate) — tracked against the exact work item, posting, or engagement. kind: standup|planning|retrospective|adhoc|direct|interview|review. Pass scheduledAt (ISO) for a future meeting and ONE of ticketId / jobId / engagementId to link it.',
    parameters: obj({ title: S, kind: S, scheduledAt: S, durationMinutes: N, ticketId: N, jobId: S, engagementId: S, projectId: N }, ['title']),
    mutates: true,
  },
  'deliverables.evaluate': {
    description: 'Use AI to evaluate a hired worker’s presented proposal/deliverable against the published requirements (same LLM-as-judge as proposals.evaluate). Caches a 0..100 overall and returns the scores.',
    parameters: obj({ deliverableId: S }, ['deliverableId']),
    mutates: true,
  },
  'deliverables.set_status': {
    description: 'Accept or request changes on a hired worker’s deliverable proposal. status: accepted|changes_requested.',
    parameters: obj({ deliverableId: S, status: S }, ['deliverableId', 'status']),
    mutates: true,
  },
  'errors.summary': {
    description: 'Answer-first rollup of the platform error log: how many exceptions in the window, how many became HTTP 500s, and the loudest source+operation faults ranked by volume. START HERE when asked "what is broken / what errors are we seeing" — then use errors.list to pull the evidence for one fault. Optional filters: sinceHours (e.g. 24), source, operation, path, handled, tenantId, q (substring), limit. Superadmin only.',
    parameters: obj({ sinceHours: N, source: S, operation: S, path: S, handled: B, tenantId: N, q: S, limit: N }),
    mutates: false,
  },
  'errors.list': {
    description: 'List raw platform error-log entries, newest first, with message, source, operation, request path, handled flag and sanitized context (stack traces are omitted — use errors.get for one entry\'s full stack). Filter by sinceHours, source, operation, path, handled (false = became an HTTP 500), tenantId or q (substring over source/operation/path/message, or the exact "Reference" id an error message showed the user). Superadmin only.',
    parameters: obj({ sinceHours: N, source: S, operation: S, path: S, handled: B, tenantId: N, q: S, limit: N, offset: N }),
    mutates: false,
  },
  'errors.get': {
    description: 'Get ONE platform error-log entry by id with its full stack trace and sanitized context — the drill-down after errors.summary/errors.list identifies the fault worth fixing. Superadmin only.',
    parameters: obj({ id: N }, ['id']),
    mutates: false,
  },
  'errors.sources': {
    description: 'List the distinct source modules present in the platform error log (optionally within the last sinceHours), so you can pick a valid `source` filter for errors.list / errors.summary. Superadmin only.',
    parameters: obj({ sinceHours: N }),
    mutates: false,
  },
});
