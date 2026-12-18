/**
 * The self-hosted engine runs converted handlers the way the platform does (HOST-G015, M6):
 * `:param` routes through the platform's own matcher, `dataWrite` through the platform's
 * collection endpoint (and its caps), `respond.status` honoured, and a refused write
 * answered with the refusal's status. The engine source is generated, then actually
 * imported and called — a string assertion cannot tell whether it runs.
 */
import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import type { MaterializeContext } from '../hostingStrategy';
import { parseHandlerSpec, type HandlerSpec } from '../handlerSpec';
import { renderHandlerEngineSource } from './handlerEngineSource';

const spec = (raw: Record<string, unknown>, name: string): HandlerSpec => {
  const parsed = parseHandlerSpec(raw, name);
  if (!parsed.ok) throw new Error(parsed.reason);
  return parsed.spec;
};

const HANDLERS = [
  spec({ route: '/todos/new', method: 'GET', verify: 'none', steps: [], respond: { kind: 'json', body: { form: true } } }, 'srv-new'),
  spec({ route: '/todos/:id', method: 'GET', verify: 'none', steps: [], respond: { kind: 'json', body: { id: '{{params.id}}' }, status: 202 } }, 'srv-one'),
  spec({
    route: '/todos', method: 'POST', verify: 'none',
    steps: [{ kind: 'dataWrite', id: 'saved', collection: 'srv-todos', record: '{{body}}' }],
    respond: { kind: 'json', body: { created: true, id: '{{steps.saved.id}}' }, status: 201 },
  }, 'srv-add'),
];

const context: MaterializeContext = {
  projectId: 7, tenantId: 1, projectName: 'Todos', ingressUrl: 'https://api.test/hooks/tok',
  handlers: HANDLERS, connectors: [], secretNames: [], requiredSecretNames: [], apiOrigin: 'https://api.test',
};

type Engine = { handleRequest(request: Request, env: Record<string, string>): Promise<Response | null> };
let engine: Engine;
const ENV = { BUILDERFORCE_API_KEY: 'bfk_test' };

beforeAll(async () => {
  const dir = mkdtempSync(join(tmpdir(), 'bf-engine-'));
  const file = join(dir, 'engine.mjs');
  writeFileSync(file, renderHandlerEngineSource(context));
  engine = (await import(/* @vite-ignore */ pathToFileURL(file).href)) as Engine;
});

afterEach(() => { vi.unstubAllGlobals(); });

const post = (path: string, body: unknown) =>
  new Request(`https://backend.example${path}`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });

describe('self-hosted engine — converted handlers', () => {
  it('regression: a :param route binds params and answers with respond.status', async () => {
    const res = await engine.handleRequest(new Request('https://backend.example/todos/42'), ENV);
    expect(res?.status).toBe(202);
    expect(await res!.json()).toEqual({ id: '42' });
  });

  it('regression: an exact route still beats a :param route, as on the platform', async () => {
    const res = await engine.handleRequest(new Request('https://backend.example/todos/new'), ENV);
    expect(await res!.json()).toEqual({ form: true });
  });

  it('regression: dataWrite posts the record to the platform collection endpoint', async () => {
    const fetchMock = vi.fn(async () => Response.json({ ok: true, id: 12 }, { status: 201 }));
    vi.stubGlobal('fetch', fetchMock);
    const res = await engine.handleRequest(post('/todos', { title: 'Milk' }), ENV);
    expect(res?.status).toBe(201);
    expect(await res!.json()).toEqual({ created: true, id: 12 });
    const [url, init] = fetchMock.mock.calls[0]! as unknown as [string, RequestInit];
    expect(url).toBe('https://api.test/api/backend-runtime/projects/7/collections/srv-todos');
    expect(init.method).toBe('POST');
    expect(JSON.parse(String(init.body))).toEqual({ record: { title: 'Milk' } });
    expect((init.headers as Record<string, string>).Authorization).toBe('Bearer bfk_test');
  });

  it('regression: a write the platform refuses answers with that status, not the spec’s 201', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => Response.json({ error: 'This form has reached its limit for today.' }, { status: 429 })));
    const res = await engine.handleRequest(post('/todos', { title: 'Milk' }), ENV);
    expect(res?.status).toBe(429);
    expect(await res!.json()).toEqual({ error: 'This form has reached its limit for today.' });
  });

  it('refuses a write without the workspace key instead of claiming it stored', async () => {
    const res = await engine.handleRequest(post('/todos', { title: 'Milk' }), {});
    expect(res?.status).toBe(500);
  });
});
