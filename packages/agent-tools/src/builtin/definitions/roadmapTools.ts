import { named } from './named.js';
import { N, obj, S } from '../builtinToolSchema.js';

export const roadmapTools = named({
  'roadmap.list': {
    description: 'List product roadmap items, optionally for one project (pass projectId). The UI groups them by horizon (now / next / later).',
    parameters: obj({ projectId: N }),
    mutates: false,
  },
  'roadmap.get': {
    description: 'Get one roadmap item by id (uuid).',
    parameters: obj({ id: S }, ['id']),
    mutates: false,
  },
  'roadmap.create': {
    description: 'Create a product roadmap item. title is required; horizon = now|next|later (default now); status defaults to "planned" (set "shipped" to mark it delivered). Optionally attach to a project (projectId) and set theme / priority / targetDate (ISO) / notes.',
    mutates: true,
  },
  'roadmap.update': {
    description: 'Update a roadmap item (title / horizon / status / theme / priority / targetDate / notes / projectId). Set status="shipped" to mark it delivered.',
    mutates: true,
  },
  'roadmap.delete': {
    description: 'Delete a roadmap item by id.',
    parameters: obj({ id: S }, ['id']),
    mutates: true,
  },
});
