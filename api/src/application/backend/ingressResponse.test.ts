import { expect, it, vi } from 'vitest';
import { fakeDb } from '../../../test/fakeDb';
import { dispatchIngressRequest } from './ingress';
import { executeHandler } from './handlerRuntime';
import type { HandlerSpec } from './handlerSpec';

const handler: HandlerSpec = {
  name: 'srv-save', method: 'POST', route: '/save', verify: 'none',
  steps: [{ id: 'saved', kind: 'dataWrite', collection: 'srv-items', record: { item: 'box' } }],
  respond: { kind: 'json', status: 201, body: { created: true } },
};
const deps = {
  llm: vi.fn(), callConnector: vi.fn(), readCollection: vi.fn(),
  writeCollection: async () => { throw new Error('private database detail'); },
};
const ingressUrl = 'https://example.org/api';
let spec: HandlerSpec;
vi.mock('./index', () => ({
  loadHandlersCached: async () => ({ specs: [spec], errors: [] }),
  projectDisplayName: async () => 'Shop',
  recordBackendRequest: vi.fn(async () => {}),
}));
vi.mock('./ingressRuntimeDeps', () => ({ ingressRuntimeDeps: () => deps }));

async function dispatch(next: HandlerSpec) {
  spec = next;
  const result = await dispatchIngressRequest({
    env: { UPLOADS: {} } as never, db: fakeDb() as never,
    target: { projectId: 1, tenantId: 2, ingressUrl, rateLimitKey: 'ingress-response' },
    request: new Request(ingressUrl + next.route, { method: next.method }),
    route: next.route,
  });
  if (!result.matched) throw new Error(result.detail);
  return result.response;
}

it('regression: a throwing writer refuses the request and never exposes database details in the response or step errors', async () => {
  const run = await executeHandler(handler, {
    body: {}, query: {}, headers: {}, project: { id: 1, name: 'Shop', ingressUrl },
  }, deps);
  expect(run.status).toBe(500);
  expect(run.steps[0]).toMatchObject({ ok: false, error: 'Collection write failed' });
  expect(JSON.stringify(run)).not.toContain('private database detail');
  const response = await dispatch(handler);
  expect(response.status).toBe(500);
  expect(await response.json()).toEqual({ error: 'Collection write failed' });
});

it.each([204, 205, 304])('regression: ingress preserves status %i with a null body', async (status) => {
  const response = await dispatch({
    ...handler, steps: [],
    respond: status === 204 ? { kind: 'empty' } : { kind: 'json', status, body: { ignored: true } },
  });
  expect(response.status).toBe(status);
  expect(response.body).toBeNull();
});
