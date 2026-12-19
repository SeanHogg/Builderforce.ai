import { describe, expect, it } from 'vitest';
import { parseHandlerSpec } from '../handlerSpec';
import { applyPlan } from './apply';
import { classifyRoute, type ConnectorTarget } from './classify';
import { detectServer } from './detect';
import { validateRuleRoute } from './validateProposal';
import type { ClassifiedRoute } from './types';

const { parseSync } = await import('oxc-parser');
const parse = (path: string, source: string) => parseSync(path, source);

const STRIPE: ConnectorTarget = {
  key: 'stripe',
  baseUrl: 'https://api.stripe.com/v1',
  actions: [{ key: 'get_customer', method: 'GET', path: '/customers/{id}' }],
};

async function classify(lines: string[], framework: 'express' | 'hono' = 'express', connectors: ConnectorTarget[] = []) {
  const head = framework === 'express'
    ? ["import express from 'express';", 'const app = express();']
    : ["import { Hono } from 'hono';", 'const app = new Hono();'];
  const detected = await detectServer([{ path: 'server.ts', source: [...head, ...lines].join('\n') }], parse);
  return Object.fromEntries((detected?.routes ?? []).map((r) => [`${r.method} ${r.path}`, classifyRoute(r, connectors)])) as Record<string, ClassifiedRoute>;
}

/** Every rule document must be a spec the ingress serves and the contract run passes. */
async function expectServable(route: ClassifiedRoute) {
  if (route.outcome.status !== 'rule') throw new Error(`expected rule, got ${JSON.stringify(route.outcome)}`);
  const parsed = parseHandlerSpec(route.outcome.document, route.outcome.handlerName);
  if (!parsed.ok) throw new Error(parsed.reason);
  // The contract run (and the scope check) keep a servable rule a rule.
  expect((await validateRuleRoute(route)).outcome.status).toBe('rule');
  return parsed.spec;
}

describe('classifyRoute — rules', () => {
  it('converts a literal json response into a static json handler', async () => {
    const routes = await classify(["app.get('/api/health', (req, res) => res.json({ ok: true, version: 2 }));"]);
    const spec = await expectServable(routes['GET /api/health']!);
    expect(spec).toMatchObject({ route: '/health', method: 'GET', verify: 'none', steps: [] });
    expect(spec.name).toMatch(/^srv-get-health-[0-9a-f]{8}$/);
    expect(routes['GET /api/health']!.outcome).toMatchObject({ status: 'rule' });
    expect(spec.respond).toEqual({ kind: 'json', body: { ok: true, version: 2 } });
  });

  it('templates json built from req.params and req.query; params are lowercase', async () => {
    const routes = await classify(["app.get('/api/users/:userId', (req, res) => { res.json({ id: req.params.userId, q: req.query.q }); });"]);
    const spec = await expectServable(routes['GET /api/users/:userId']!);
    expect(spec.route).toBe('/users/:userid');
    expect(spec.respond).toEqual({ kind: 'json', body: { id: '{{params.userid}}', q: '{{query.q}}' } });
  });

  it('regression: an in-memory array store becomes data / dataWrite steps on its OWN srv- collection (H1)', async () => {
    const routes = await classify([
      'const todos = [];',
      "app.get('/api/todos', (req, res) => res.json(todos));",
      "app.post('/api/todos', (req, res) => { todos.push(req.body); res.status(201).json({ created: true }); });",
    ]);
    const list = await expectServable(routes['GET /api/todos']!);
    expect(list.steps).toEqual([{ kind: 'data', id: 'rows', collection: 'srv-todos', limit: 100 }]);
    expect(list.respond).toMatchObject({ kind: 'text', text: '{{steps.rows.records}}' });
    expect(routes['GET /api/todos']!.outcome).toMatchObject({ status: 'rule' });
    const create = await expectServable(routes['POST /api/todos']!);
    expect(create.steps).toEqual([{ kind: 'dataWrite', id: 'saved', collection: 'srv-todos', record: '{{body}}' }]);
    expect(create.respond).toEqual({ kind: 'json', body: { created: true }, status: 201 });
    // Round 6: a save opens the collection to public writes, so it waits for approval too.
    expect(routes['POST /api/todos']!.outcome).toMatchObject({ status: 'rule' });
  });

  it('regression: two lookups in one handler get distinct step ids (M8)', async () => {
    const routes = await classify([
      'const users = [];',
      "app.get('/api/pair', (req, res) => res.json({ a: users.find((u) => u.ref === req.query.a), b: users.find((u) => u.ref === req.query.b) }));",
    ]);
    const spec = await expectServable(routes['GET /api/pair']!);
    expect(spec.steps.map((s) => s.id)).toEqual(['row', 'row2']);
  });

  it('records the classifier version in the source block', async () => {
    const routes = await classify(["app.get('/api/health', (req, res) => res.json({ ok: true }));"]);
    const outcome = routes['GET /api/health']!.outcome;
    expect(outcome.status === 'rule' && outcome.document.source).toMatchObject({ by: 'rule', classifier: expect.any(Number) });
  });

  it('reads Hono request helpers and status arguments', async () => {
    const routes = await classify(["app.post('/api/echo/:id', async (c) => { const body = await c.req.json(); return c.json({ id: c.req.param('id'), title: body.title }, 201); });"], 'hono');
    const spec = await expectServable(routes['POST /api/echo/:id']!);
    expect(spec.respond).toEqual({ kind: 'json', body: { id: '{{params.id}}', title: '{{body.title}}' }, status: 201 });
  });

  it('converts a fetch onto a CONNECTED connector action, and only then', async () => {
    const lines = ["app.get('/api/customer', async (req, res) => { const r = await fetch('https://api.stripe.com/v1/customers/cus_1'); const data = await r.json(); res.json(data); });"];
    const connected = await expectServable((await classify(lines, 'express', [STRIPE]))['GET /api/customer']!);
    expect(connected.steps).toEqual([{ kind: 'connector', id: 'call', connector: 'stripe', actionKey: 'get_customer', input: { id: 'cus_1' } }]);
    const notConnected = (await classify(lines))['GET /api/customer']!;
    expect(notConnected.outcome).toMatchObject({ status: 'needsAgent', reason: 'outbound-fetch' });
  });

  it('regression: a fetch with an Authorization header becomes a connector step that needs approval', async () => {
    // The rules drop `headers`: the step runs on the workspace's connected account instead,
    // so a person must see and approve it before it goes live.
    const lines = ["app.get('/api/customer', async (req, res) => { const r = await fetch('https://api.stripe.com/v1/customers/cus_1', { headers: { Authorization: 'Bearer sk_live_x' } }); res.json(await r.json()); });"];
    const route = (await classify(lines, 'express', [STRIPE]))['GET /api/customer']!;
    await expectServable(route);
    expect(route.outcome).toMatchObject({ status: 'rule' });

    // ...and the first apply, with no approval, writes nothing live.
    const saved: string[] = [];
    const store = {
      readServerHandlers: async () => new Map<string, Record<string, unknown>>(),
      save: async (name: string) => { saved.push(name); return { ok: true } as never; },
      remove: async () => undefined,
    };
    const result = await applyPlan({ routes: [route] }, store);
    expect(result.awaitingApproval).toHaveLength(1);
    expect(saved).toEqual([]);
  });
});

describe('approval (round 7: every rule route)', () => {
  it('regression: a route that SAVES data waits for approval — it opens a collection to public writes (round 6)', async () => {
    const routes = await classify(['const todos = [];', "app.post('/api/todos', (req, res) => { todos.push(req.body); res.status(201).json({ ok: true }); });"]);
    expect(routes['POST /api/todos']!.outcome).toMatchObject({ status: 'rule' });
  });

  it('regression: a static respond-only GET route awaits approval — no converted route goes live unreviewed', async () => {
    const health = (await classify(["app.get('/api/health', (req, res) => res.json({ ok: true }));"]))['GET /api/health']!;
    expect(health.outcome).toMatchObject({ status: 'rule' });
    const outcome = health.outcome as { document: Record<string, unknown> };
    expect(outcome.document.steps).toEqual([]);
    expect(outcome.document.source).toMatchObject({ classifier: 5 });

    // ...and the first apply, with no approval, writes nothing live.
    const saved: string[] = [];
    const store = {
      readServerHandlers: async () => new Map<string, Record<string, unknown>>(),
      save: async (name: string) => { saved.push(name); return { ok: true } as never; },
      remove: async () => undefined,
    };
    const result = await applyPlan({ routes: [health] }, store);
    expect(result.awaitingApproval).toEqual([(health.outcome as { handlerName: string }).handlerName]);
    expect(saved).toEqual([]);
  });

  it('carries the guards detection found, and whether the route is terminal, onto the classified route', async () => {
    const health = (await classify(["app.get('/api/health', (req, res) => res.json({ ok: true }));"]))['GET /api/health']!;
    expect(health.guards).toEqual([]);
    expect(health.terminal).toBe(true);
  });
});

describe('classifyRoute — find by an email-named field (round 7, M4)', () => {
  it('regression: a find-by-email goes to the agent — a converted read never hands back an email', async () => {
    for (const field of ['email', 'contactEmail', 'user_email']) {
      const routes = await classify(['const users = [];', `app.get('/api/user', (req, res) => res.json(users.find((u) => u.${field} === req.query.e)));`]);
      expect(routes['GET /api/user']!.outcome).toMatchObject({ status: 'needsAgent', reason: 'email-lookup' });
    }
    // A find by any other field is still a rule.
    const routes = await classify(['const users = [];', "app.get('/api/user', (req, res) => res.json(users.find((u) => u.ref === req.query.r)));"]);
    expect(routes['GET /api/user']!.outcome).toMatchObject({ status: 'rule' });
  });
});

describe('classifyRoute — agent and unsupported', () => {
  it('sends branching to the agent with a reason', async () => {
    const routes = await classify(["app.get('/api/x', (req, res) => { if (req.query.a) { return res.json({ a: 1 }); } res.json({}); });"]);
    expect(routes['GET /api/x']!.outcome).toMatchObject({ status: 'needsAgent', reason: 'control-flow', handlerName: expect.stringMatching(/^srv-get-x-[0-9a-f]{8}$/) });
  });

  it('regression: a fetch URL with a malformed escape goes to the agent instead of throwing (M8)', async () => {
    const lines = ["app.get('/api/customer', async (req, res) => { const r = await fetch('https://api.stripe.com/v1/customers/cus_%E0%A4%A'); res.json(await r.json()); });"];
    const routes = await classify(lines, 'express', [STRIPE]);
    expect(routes['GET /api/customer']!.outcome).toMatchObject({ status: 'needsAgent', reason: 'outbound-fetch' });
  });

  it('regression: setInterval inside a handler makes the route unsupported', async () => {
    const routes = await classify(["app.post('/api/tick', (req, res) => { setInterval(() => {}, 1000); res.json({}); });"]);
    expect(routes['POST /api/tick']!.outcome).toEqual({ status: 'unsupported', reason: 'background-timer' });
  });

  it('sends a spread record to the agent rather than dropping fields', async () => {
    const routes = await classify(['const items = [];', "app.post('/api/items', (req, res) => { items.push({ ...req.body, done: false }); res.json({}); });"]);
    expect(routes['POST /api/items']!.outcome).toMatchObject({ status: 'needsAgent', reason: 'spread' });
  });

  it('marks a route that uses a blocked module unsupported, with the blocker as reason', async () => {
    const routes = await classify([
      "import { exec } from 'child_process';",
      "app.post('/api/run', (req, res) => { exec('ls'); res.json({}); });",
    ]);
    expect(routes['POST /api/run']!.outcome).toEqual({ status: 'unsupported', reason: 'child-process' });
  });

  it('marks a route outside /api unsupported — a hosted site serves files there', async () => {
    const routes = await classify(["app.get('/health', (req, res) => res.json({ ok: true }));"]);
    expect(routes['GET /health']!.outcome).toEqual({ status: 'unsupported', reason: 'outside-api-path' });
  });

  it('marks wildcard and computed paths unsupported', async () => {
    const routes = await classify(["app.get('/api/*', (req, res) => res.json({}));", "const p = '/api/z';", 'app.get(p, (req, res) => res.json({}));']);
    expect(routes['GET /api/*']!.outcome).toEqual({ status: 'unsupported', reason: 'path-pattern' });
    expect(routes['GET (dynamic)']!.outcome).toEqual({ status: 'unsupported', reason: 'dynamic-path' });
  });
});
