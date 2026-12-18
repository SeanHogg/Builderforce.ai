/**
 * Route parameters on the shared ingress (HOST-G015): a converted `/todos/:id` must
 * answer on the hosted site exactly as the server it replaced did.
 */

import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fakeDb } from '../../../test/fakeDb';
import { dispatchIngressRequest } from './ingress';
import type { HandlerSpec } from './handlerSpec';

let handlers: { specs: HandlerSpec[]; errors: Array<{ path: string; reason: string }>; retired?: HandlerSpec[] };

vi.mock('./index', async (importOriginal) => {
  const actual = await importOriginal<typeof import('./index')>();
  return {
    ...actual,
    loadHandlersCached: vi.fn(async () => handlers),
    projectDisplayName: vi.fn(async () => 'Acme'),
    recordBackendRequest: vi.fn(async () => {}),
  };
});

const spec = (over: Partial<HandlerSpec>): HandlerSpec => ({
  name: 'h',
  route: '/todos/:id',
  method: 'GET',
  verify: 'none',
  steps: [],
  respond: { kind: 'json', body: { id: '{{params.id}}' } },
  ...over,
});

const target = { projectId: 7, tenantId: 3, ingressUrl: 'https://acme.builderforce.ai/api', rateLimitKey: 'site-ingress:1' };
const env = { UPLOADS: {} } as never;

const get = (route: string) => dispatchIngressRequest({
  env,
  db: fakeDb() as never,
  target,
  request: new Request(`https://acme.builderforce.ai/api${route}`),
  route,
});

beforeEach(() => {
  handlers = { specs: [spec({})], errors: [] };
});

describe('dispatchIngressRequest — route params', () => {
  it('regression: /todos/:id binds params.id into the template scope, case kept', async () => {
    const result = await get('/todos/Ab12');
    if (!result.matched) throw new Error('unmatched');
    await expect(result.response.json()).resolves.toEqual({ id: 'Ab12' });
  });

  it('regression: an exact route wins over a param route', async () => {
    handlers = {
      specs: [spec({ name: 'byId' }), spec({ name: 'new', route: '/todos/new', respond: { kind: 'json', body: { which: 'new' } } })],
      errors: [],
    };
    const result = await get('/todos/new');
    if (!result.matched) throw new Error('unmatched');
    await expect(result.response.json()).resolves.toEqual({ which: 'new' });
  });
});
