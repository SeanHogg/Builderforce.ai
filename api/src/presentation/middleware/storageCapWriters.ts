/**
 * STORAGE_CAP_WRITERS: the direct routes that APPEND tenant data and are therefore refused with
 * `402 storage_cap_reached` once the workspace is at its storage allowance. DATA, not code:
 * `storageCapGuard` reads this list, so protecting a new writer route is one line here and a
 * route file never names the guard.
 *
 * WHAT BELONGS. Routes that write canvas history (graph, commands, templates, timeline),
 * create sessions, upload files, and import datasets. Patterns are Hono-style paths
 * (`:param` = one segment, trailing `*` = the rest).
 *
 * WHAT DOES NOT. Reads, deletes, billing, auth and membership are never listed: a capped tenant
 * must be able to clean up, pay and sign in. A merge of sessions is reached by two routes, one of
 * which also deletes, so its use case asks (`sessionWork.ts`). Writers that do not come from a route
 * (chat messages, the ingest engines, board rewrites by agents) call `assertTenantStorageAvailable`
 * from inside the writer instead, because they have no path to list and, for key-authenticated
 * ingest, no tenant until the collector resolves.
 */
export interface StorageCapWriter {
  method: 'POST' | 'PUT' | 'PATCH';
  path: string;
}

const w = (method: StorageCapWriter['method'], path: string): StorageCapWriter => ({ method, path });

export const STORAGE_CAP_WRITERS: readonly StorageCapWriter[] = [
  // Uploads.
  w('POST', '/api/assets'),
  w('POST', '/api/projects/:projectId/media'),
  // Dataset rows (training corpora).
  w('POST', '/api/ide/datasets/import'),
  w('POST', '/api/ide/datasets/generate'),
  // Canvas history: sessions and everything that appends a revision, event or message to one.
  w('POST', '/api/creation-sessions'),
  w('PUT', '/api/creation-sessions/:id/graph'),
  w('POST', '/api/creation-sessions/:id/commands'),
  w('POST', '/api/creation-sessions/:id/timeline'),
  w('POST', '/api/creation-sessions/:id/comments'),
  w('POST', '/api/creation-sessions/:id/duplicate'),
  w('POST', '/api/creation-sessions/:id/branches'),
  w('POST', '/api/creation-sessions/:id/checkpoints'),
  w('POST', '/api/creation-sessions/:id/templates/:templateId/apply'),
];

/** A listed path as an anchored regular expression. */
function toPattern(path: string): RegExp {
  const source = path
    .split('/')
    .map((segment) => (segment.startsWith(':') ? '[^/]+' : segment === '*' ? '.*' : segment.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')))
    .join('/');
  return new RegExp(`^${source}/?$`);
}

const COMPILED = STORAGE_CAP_WRITERS.map((writer) => ({ method: writer.method, pattern: toPattern(writer.path) }));

/** Is `method path` one of the registered capped writers? */
export function isStorageCapWriter(method: string, path: string): boolean {
  const verb = method.toUpperCase();
  return COMPILED.some((writer) => writer.method === verb && writer.pattern.test(path));
}
