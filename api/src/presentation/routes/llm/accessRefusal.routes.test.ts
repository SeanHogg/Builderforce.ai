/**
 * Every authenticated gateway route answers an unauthenticated caller with the refusal and does
 * nothing else. The routes are read off the MOUNTED routers, so a new route is covered the moment
 * it is mounted: a public one has to be named in `PUBLIC_ROUTES` below, on purpose.
 */
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { Hono } from 'hono';
import type { Db } from '../../../infrastructure/database/connection';
import type { HonoEnv } from '../../../env';

const mocks = vi.hoisted(() => ({ accessOrRefusal: vi.fn(async () => Response.json({ error: 'refused' }, { status: 401 })) }));
vi.mock('./access', async (original) => ({ ...(await original<typeof import('./access')>()), accessOrRefusal: mocks.accessOrRefusal }));

import { createLlmRoutes } from '../llmRoutes';
import { createSemanticCacheRoutes } from '../semanticCacheRoutes';
import { createVideoRoutes } from '../videoRoutes';
import { createBackendRuntimeRoutes } from '../backendRuntimeRoutes';

/** Served without a tenant: the public catalog, the model list (anonymous callers get the free pool) and health. */
const PUBLIC_ROUTES = ['GET /v1/catalog', 'GET /v1/models', 'GET /v1/health'];

/** An object that records any property a handler reads off it (`then` is the promise machinery's own probe). */
function untouchable(touched: string[], label: string): object {
  return new Proxy({}, { get: (_target, key) => { if (key !== 'then') touched.push(`${label}.${String(key)}`); return undefined; } });
}

const dbTouched: string[] = [];
const routers: Record<string, Hono<HonoEnv>> = {
  llm: createLlmRoutes(),
  semanticCache: createSemanticCacheRoutes(),
  video: createVideoRoutes(),
  backendRuntime: createBackendRuntimeRoutes(untouchable(dbTouched, 'db') as Db),
};
/** One case per method + path; `ALL` entries are middleware, not routes. */
const routes = Object.entries(routers).flatMap(([name, router]) =>
  [...new Set(router.routes.filter((r) => r.method !== 'ALL').map((r) => `${r.method} ${r.path}`))].map((route) => ({ name, router, route })));
const authenticated = routes.filter(({ name, route }) => name !== 'llm' || !PUBLIC_ROUTES.includes(route));

afterEach(() => { vi.unstubAllGlobals(); mocks.accessOrRefusal.mockClear(); dbTouched.length = 0; });

describe('unauthenticated gateway callers', () => {
  it('walks every mounted router, and only real public routes are exempt', () => {
    for (const name of Object.keys(routers)) expect(authenticated.some((r) => r.name === name), name).toBe(true);
    const mounted = routes.filter((r) => r.name === 'llm').map((r) => r.route);
    expect(PUBLIC_ROUTES.filter((route) => !mounted.includes(route))).toEqual([]);
  });

  it.each(authenticated)('regression: $name $route answers the refusal and does no work', async ({ router, route }) => {
    const [method, path] = route.split(' ') as [string, string];
    const touched: string[] = [];
    const fetched = vi.fn();
    vi.stubGlobal('fetch', fetched);
    const request = new Request(`http://gateway.test${path.replace(/:\w+(\{[^}]*\})?/g, '1')}`, {
      method,
      ...(method === 'GET' ? {} : { body: '{}', headers: { 'content-type': 'application/json', 'content-length': '2' } }),
    });

    const res = await router.request(request, undefined, untouchable(touched, 'env') as HonoEnv['Bindings']);

    expect(res.status).toBe(401);
    expect(await res.json()).toEqual({ error: 'refused' });
    expect(mocks.accessOrRefusal).toHaveBeenCalledTimes(1);
    expect(touched).toEqual([]);
    expect(dbTouched).toEqual([]);
    expect(request.bodyUsed).toBe(false);
    expect(fetched).not.toHaveBeenCalled();
  });
});
