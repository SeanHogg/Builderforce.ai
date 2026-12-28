import { named } from './named.js';
import { N, obj, S } from '../builtinToolSchema.js';

export const strategyTools = named({
  'portfolios.list': {
    description: 'List portfolios (top of the strategy hierarchy; compact: id/name/status/owner/targetDate + snippet), capped by limit (default 50, max 200).',
    parameters: obj({ limit: N }),
    mutates: false,
  },
  'portfolios.create': {
    description: 'Create a portfolio (a strategic grouping that initiatives and OKRs attach to).',
    mutates: true,
  },
  'portfolios.update': {
    description: "Update a portfolio (name/description/status/targetDate).",
    mutates: true,
  },
  'initiatives.list': {
    description: 'List initiatives (programs of work under a portfolio; compact: id/portfolioId/name/status/owner/dates + snippet), capped by limit (default 50, max 200).',
    parameters: obj({ limit: N }),
    mutates: false,
  },
  'initiatives.create': {
    description: 'Create an initiative under a portfolio (pass portfolioId). startDate and targetDate are REQUIRED (YYYY-MM-DD): an initiative with no window renders permanently unscoped on the planning spine, because a brand-new initiative has no children for its dates to be derived from.',
    mutates: true,
  },
  'initiatives.update': {
    description: 'Update an initiative (name/description/status/portfolioId/dates). Pass portfolioId to MOVE the initiative into that portfolio, or portfolioId=null to unassign it (make it a top-level initiative under no portfolio).',
    mutates: true,
  },
  'objectives.list': {
    description: 'List OKR objectives — the strategic goals on the Portfolio ▸ OKRs tab, NOT board Epics (compact: id/title/status/period/owner + snippet), capped by limit (default 50, max 200).',
    parameters: obj({ limit: N }),
    mutates: false,
  },
  'objectives.create': {
    mutates: true,
  },
  'objectives.update': {
    description: 'Update an OKR objective (title/description/status/period/OWNER/dates). REASSIGN the objective\'s owner (the parent scope shown on the Portfolio ▸ OKRs tab) by passing exactly ONE of portfolioId / initiativeId / projectId and setting the other two to null — e.g. { portfolioId: "pf_123", initiativeId: null, projectId: null } attaches it to that portfolio. Pass all three null to make it an org-level (workspace) objective owned by nothing. Omit a field entirely to leave it unchanged.',
    mutates: true,
  },
  'objectives.add_link': {
    description: 'Link a delivery work-item to an OKR objective — the lineage edge. linkKind="initiative" needs initiativeId; "epic"/"task" needs the numeric taskId (an Epic IS a task with taskType="epic"). Connects board work to the objective it advances.',
    parameters: obj({ objectiveId: S, linkKind: { type: 'string', enum: ['initiative', 'epic', 'task'] }, initiativeId: S, taskId: N }, ['objectiveId', 'linkKind']),
    mutates: true,
  },
  'objectives.remove_link': {
    description: 'Remove an objective ▸ work-item link by linkId.',
    parameters: obj({ objectiveId: S, linkId: S }, ['objectiveId', 'linkId']),
    mutates: true,
  },
  'work_items.convert_type': {
    description: 'Change a work-item\'s TYPE across the board ⇄ OKR boundary. Use this to fix items modelled as the wrong type — e.g. an Epic named "OKR 1 …" that should be a real OKR Objective (so it appears on the OKRs tab + satisfies the project 360 "Direction"). fromKind = what it is now (task|epic = a board task; objective = an OKR); id = the numeric task id, or the objective uuid; toKind = what to make it. Promoting a board item to an objective re-links its child tasks to the new objective and scopes it to the item\'s project; demoting an objective to a task/epic re-parents its linked tasks and DROPS its key results. For objective → task/epic on an objective with no project, pass projectId.',
    parameters: obj({ fromKind: { type: 'string', enum: ['task', 'epic', 'objective'] }, id: S, toKind: { type: 'string', enum: ['task', 'epic', 'objective'] }, projectId: N }, ['fromKind', 'id', 'toKind']),
    mutates: true,
  },
  'objectives.promote_orphans': {
    description: 'Bulk-fix OKRs modelled as the wrong TYPE: promote EVERY board Epic whose title starts with "OKR" (e.g. "OKR 1 — Grow revenue") into a real OKR Objective, so it appears on the Portfolio ▸ OKRs tab and satisfies each project\'s 360 "Direction". One call sweeps the whole workspace; pass projectId to limit it to one board. Skips Epics already linked to an objective. Manager action. Returns { promoted, ids }.',
    parameters: obj({ projectId: N }),
    mutates: true,
  },
  'key_results.list': {
    description: 'List key results (the measurable targets under OKR objectives; compact: id/objectiveId/title/metric/current/target/unit/status), capped by limit (default 50, max 200).',
    parameters: obj({ limit: N }),
    mutates: false,
  },
  'key_results.create': {
    description: 'Create a measurable Key Result under an Objective (objectiveId). A KR moves startValue→targetValue; progress rolls up into the objective and the OKR dashboard. metricType: number|percent|currency|boolean; status: on_track|at_risk|off_track|done. Give each objective 2–5. Idempotent: a KR with the same title already under that objective is returned ({ deduped: true, … }) instead of duplicated.',
    parameters: obj({ objectiveId: S, title: S, metricType: { type: 'string', enum: ['number', 'percent', 'currency', 'boolean'] }, startValue: N, targetValue: N, currentValue: N, unit: S, status: { type: 'string', enum: ['on_track', 'at_risk', 'off_track', 'done'] } }, ['objectiveId', 'title']),
    mutates: true,
  },
  'key_results.update': {
    description: 'Update a key result — most often currentValue to record progress (also title/metricType/start/target/unit/status).',
    parameters: obj({ id: S, title: S, metricType: { type: 'string', enum: ['number', 'percent', 'currency', 'boolean'] }, startValue: N, targetValue: N, currentValue: N, unit: S, status: { type: 'string', enum: ['on_track', 'at_risk', 'off_track', 'done'] } }, ['id']),
    mutates: true,
  },
  'portfolios.delete': {
    description: 'Delete a portfolio.',
    parameters: obj({ id: S }, ['id']),
    mutates: true,
  },
  'initiatives.delete': {
    description: 'Delete an initiative.',
    parameters: obj({ id: S }, ['id']),
    mutates: true,
  },
  'objectives.delete': {
    description: 'Delete an OKR objective (and its key results).',
    parameters: obj({ id: S }, ['id']),
    mutates: true,
  },
  'key_results.delete': {
    description: 'Delete a key result.',
    parameters: obj({ id: S }, ['id']),
    mutates: true,
  },
});
