import { named } from './named.js';
import { B, N, obj, S } from '../builtinToolSchema.js';

export const dashboardsTools = named({
  'registered_agents.list': {
    description: 'List tenant-registered endpoint agents (claude/openai/ollama/http).',
    parameters: obj({}),
    mutates: false,
  },
  'dashboards.list': {
    description: "List the workspace's saved dashboards (with their widgets).",
    parameters: obj({}),
    mutates: false,
  },
  'dashboards.create': {
    description: 'Create a saved dashboard.',
    parameters: obj({ name: S, isDefault: B }, ['name']),
    mutates: true,
  },
  'dashboards.update': {
    description: 'Rename a dashboard or set it as the default.',
    parameters: obj({ id: N, name: S, isDefault: B }, ['id']),
    mutates: true,
  },
  'dashboards.delete': {
    description: 'Delete a saved dashboard (and its widgets).',
    parameters: obj({ id: N }, ['id']),
    mutates: true,
  },
  'dashboards.add_widget': {
    description: 'Add a widget charting a whitelisted metric to a dashboard. viz: stat|bar|line|gauge.',
    parameters: obj({ dashboardId: N, metricKey: S, viz: { type: 'string', enum: ['stat', 'bar', 'line', 'gauge'] }, title: S, position: N }, ['dashboardId', 'metricKey']),
    mutates: true,
  },
  'dashboards.update_widget': {
    description: 'Update a dashboard widget (metric, viz, title or position).',
    parameters: obj({ dashboardId: N, widgetId: N, metricKey: S, viz: { type: 'string', enum: ['stat', 'bar', 'line', 'gauge'] }, title: S, position: N }, ['dashboardId', 'widgetId']),
    mutates: true,
  },
  'dashboards.remove_widget': {
    description: 'Remove a widget from a dashboard.',
    parameters: obj({ dashboardId: N, widgetId: N }, ['dashboardId', 'widgetId']),
    mutates: true,
  },
});
