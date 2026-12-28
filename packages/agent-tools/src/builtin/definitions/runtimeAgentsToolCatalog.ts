import { named } from './named.js';

export const runtimeAgentsToolCatalog = named({
  'runtime.agents.list': {
    mutates: false,
  },
  'runtime.agents.start': {
    mutates: true,
  },
});
