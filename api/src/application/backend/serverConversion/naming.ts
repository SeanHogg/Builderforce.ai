/**
 * Where a converted route lives: its handler name, its handler route and the sample
 * request it is contract-run against. Pure, so a republish names the same handler
 * the same way every time — the property `apply.ts` relies on to write nothing when
 * nothing changed.
 */

import { stableHash } from '../../../domain/replay/prescriptions/ruleEvidence';
import { normalizeRoute } from '../handlerSpec';
import { SERVER_HANDLER_PREFIX, type SampleRequest } from './types';

/** The prefix a hosted site routes to its handlers (`SITE_BACKEND_PREFIX`, without the slash). */
const SITE_API = '/api';
const NAME_MAX = 64;

/**
 * The handler route for a server path: the `/api` prefix removed, because the
 * hosted site strips it before matching (`siteServer.serveSiteBackend`). Null for a
 * path outside `/api`, which a hosted site serves as a static file instead.
 */
export function handlerRouteFor(path: string): string | null {
  const lower = path.toLowerCase();
  if (lower !== SITE_API && !lower.startsWith(`${SITE_API}/`)) return null;
  return normalizeRoute(path.slice(SITE_API.length) || '/');
}

/**
 * `srv-<method>-<slug>-<hash>`: `GET /todos/:id` → `srv-get-todos-id-1a2b3c4d`. Always a
 * valid handler name, and one per (method, route): the slug alone is lossy
 * (`/a-b` and `/a/b`, `/todos/:id` and `/todos/id` share one), so the hash of the
 * exact method and route keeps two routes from ever writing the same file.
 */
export function handlerNameFor(method: string, route: string): string {
  const slug = route.toLowerCase().replace(/:/g, '').replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '') || 'root';
  const suffix = `-${stableHash(`${method.toUpperCase()} ${route}`)}`;
  const head = `${SERVER_HANDLER_PREFIX}${method.toLowerCase()}-${slug}`;
  return `${head.slice(0, NAME_MAX - suffix.length).replace(/-+$/, '')}${suffix}`;
}

/** The request a converted handler is contract-run against: params filled, a small JSON body. */
export function sampleRequestFor(method: string, route: string): SampleRequest {
  const path = route.split('/').map((s) => (s.startsWith(':') ? `sample-${s.slice(1)}` : s)).join('/') || '/';
  const hasBody = method !== 'GET' && method !== 'DELETE';
  return { method: method === 'ANY' ? 'POST' : method, path, query: {}, body: hasBody ? { sample: 'value' } : {} };
}
