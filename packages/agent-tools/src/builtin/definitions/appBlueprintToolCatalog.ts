import { named } from './named.js';
import { N, obj } from '../builtinToolSchema.js';

export const appBlueprintToolCatalog = named({
  'app_blueprint.detect': {
    mutates: true,
  },
  'app_blueprint.get': {
    description:
      'Get the detected blueprint for a project. Returns the full blueprint including: ' +
      'package manager, framework, databases, services, environment variables, bindings, ' +
      'and deployment configuration. Returns null if no blueprint has been detected yet.',
    parameters: obj({ projectId: N }, ['projectId']),
    mutates: false,
  },
});
