import { named } from './named.js';
import { B, N, obj, S } from '../builtinToolSchema.js';

export const alertsTools = named({
  'alerts.list': {
    description: 'List threshold alert rules defined on platform metrics.',
    parameters: obj({}),
    mutates: false,
  },
  'alerts.create': {
    description: 'Create a threshold alert rule. It fires when metric over windowDays satisfies comparator vs threshold. comparator: gt|lt|gte|lte; scopeKind: tenant|project|team.',
    parameters: obj({ name: S, metric: S, comparator: { type: 'string', enum: ['gt', 'lt', 'gte', 'lte'] }, threshold: N, windowDays: N, scopeKind: { type: 'string', enum: ['tenant', 'project', 'team'] }, notifySlack: B, notifyEmail: B }, ['name', 'metric', 'comparator', 'threshold']),
    mutates: true,
  },
  'alerts.update': {
    description: 'Update an alert rule (toggle enabled, change threshold/comparator/metric/window/scope/notify channels).',
    parameters: obj({ id: S, name: S, metric: S, comparator: { type: 'string', enum: ['gt', 'lt', 'gte', 'lte'] }, threshold: N, windowDays: N, scopeKind: { type: 'string', enum: ['tenant', 'project', 'team'] }, notifySlack: B, notifyEmail: B, enabled: B, cooldownHours: N }, ['id']),
    mutates: true,
  },
  'alerts.events': {
    description: 'List recent alert firings (events), optionally filtered by status (triggered|acknowledged|resolved).',
    parameters: obj({ limit: N, status: { type: 'string', enum: ['triggered', 'acknowledged', 'resolved'] } }),
    mutates: false,
  },
  'alerts.acknowledge': {
    description: 'Acknowledge an alert firing (event).',
    parameters: obj({ id: S }, ['id']),
    mutates: true,
  },
  'audit.list': {
    description: 'List activity/audit events for the workspace (who did what, to what, when), optionally filtered by verb (e.g. "task.created", "user.login") / targetType (e.g. "task", "deployment").',
    parameters: obj({ limit: N, verb: S, targetType: S }),
    mutates: false,
  },
  'workflow_definitions.list': {
    description: 'List workflow DEFINITIONS (the visually-authored agentic graphs; compact: id/name/projectId + snippet — the full node/edge graph is dropped here, read it with workflow_definitions.get), distinct from workflow runs. Capped by limit (default 50, max 200).',
    parameters: obj({ limit: N }),
    mutates: false,
  },
  'workflow_definitions.get': {
    description: 'Get one workflow definition (with its graph) by id.',
    parameters: obj({ id: S }, ['id']),
    mutates: false,
  },
  'workflow_definitions.create': {
    description: 'Create a workflow definition (name + optional description/project).',
    parameters: obj({ name: S, description: S, projectId: N }, ['name']),
    mutates: true,
  },
  'workflow_definitions.update': {
    description: 'Update a workflow definition (name/description/project).',
    parameters: obj({ id: S, name: S, description: S, projectId: N }, ['id']),
    mutates: true,
  },
  'workflow_runs.list': {
    description: 'List workflow runs (executions), optionally filtered by status / project.',
    parameters: obj({ status: S, projectId: N }),
    mutates: false,
  },
  'workflow_runs.get': {
    description: 'Get a workflow run by id.',
    parameters: obj({ id: S }, ['id']),
    mutates: false,
  },
  'alerts.delete': {
    description: 'Delete an alert rule.',
    parameters: obj({ id: S }, ['id']),
    mutates: true,
  },
  'workflow_definitions.remove': {
    description: 'Delete a workflow definition.',
    parameters: obj({ id: S }, ['id']),
    mutates: true,
  },
});
