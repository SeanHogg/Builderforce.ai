import { named } from './named.js';

export const taskBulkToolCatalog = named({
  'tasks.list': {
    mutates: false,
  },
  'tasks.archive_many': {
    mutates: true,
  },
  'tasks.archive_where': {
    mutates: true,
  },
});
