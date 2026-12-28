import { named } from './named.js';
import { N, obj, S } from '../builtinToolSchema.js';

export const appManifestToolCatalog = named({
  'app_manifest.schema': {
    mutates: false,
  },
  'app_manifest.validate': {
    description:
      'Validate an app manifest v1 (builderforce.json). Pass the manifest as `content` (a JSON string or an object). ' +
      'Returns { ok, errors, warnings, issues } from the runtime\'s own validator. With `environment`, also reports ' +
      'which resources that environment\'s target declines to host.',
    parameters: obj({ content: { description: 'The manifest: a JSON string or an object.' }, environment: S, projectId: N }),
    mutates: false,
  },
  'app_manifest.add_agent': {
    description:
        "Declare an autonomous agent in the project's app manifest (builderforce.json) without writing code. " +
        'Pass `projectId`, the agent `id` (its key under `agents`) and the declaration as `agent`: a `role` or ' +
        '`workload` (never a model id), an optional `instructions` path, `tools` (catalog keys; [] is allowed), ' +
        '`triggers` ({ manual: true } | { cron, timezone? } | { service, event }) and `budget` ({ tokens, usd, steps }). ' +
        'The merged manifest is checked by the runtime\'s validator; any error refuses the declaration with typed ' +
        'issues and writes nothing. Enables `capabilities.agents` when the manifest has not yet.',
    parameters: obj({
        projectId: N,
        id: S,
        agent: { type: 'object', description: 'The agent declaration (the manifest\'s `agents.<id>`).', additionalProperties: true },
      }, ['projectId', 'id', 'agent']),
    mutates: true,
  },
  'app_manifest.add_agent_team': {
    mutates: true,
  },
});
