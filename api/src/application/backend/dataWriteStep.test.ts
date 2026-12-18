import { beforeEach, describe, expect, it, vi } from 'vitest';

const site = vi.hoisted(() => ({
  submit: vi.fn(),
  find: vi.fn(),
}));
// The public form endpoint's own write and the site lookup — the writer must go through THESE.
vi.mock('../ide/siteData', () => ({ submitSiteRecord: site.submit }));
vi.mock('../ide/siteTraffic', () => ({ siteForProject: site.find }));
vi.mock('../ide/siteSubmissionMeta', () => ({ siteSubmissionMeta: vi.fn(async () => ({})) }));

import { parseHandlerSpec } from './handlerSpec';
import { executeHandler, type HandlerRuntimeDeps } from './handlerRuntime';
import { parseDataWriteStep, runDataWriteStep } from './dataWriteStep';
import { siteCollectionWriter } from './siteCollectionWriter';

const doc = (step: Record<string, unknown>) => ({
  route: '/todos/:id',
  method: 'POST',
  verify: 'none',
  steps: [{ id: 'saved', ...step }],
  respond: { kind: 'json', body: { saved: '{{steps.saved.id}}', id: '{{params.id}}' }, status: 201 },
});

const deps = (write?: HandlerRuntimeDeps['writeCollection']): HandlerRuntimeDeps => ({
  llm: vi.fn(),
  callConnector: vi.fn(),
  readCollection: vi.fn(),
  ...(write ? { writeCollection: write } : {}),
});

beforeEach(() => {
  site.submit.mockReset();
  site.find.mockReset();
});

describe('parseDataWriteStep', () => {
  it('accepts a literal collection and an object or whole-template record', () => {
    expect(parseDataWriteStep({ collection: 'todos', record: '{{body}}' }, 0, 'saved', undefined)).toEqual({
      kind: 'dataWrite', id: 'saved', collection: 'todos', record: '{{body}}',
    });
    expect(parseHandlerSpec(doc({ kind: 'dataWrite', collection: 'todos', record: { title: '{{body.title}}' } }), 'x').ok).toBe(true);
  });

  it('regression: a dataWrite cannot name its collection by template or by another address', () => {
    for (const collection of ['{{query.target}}', 'other-site/todos', '../todos', 'Todos', '']) {
      const parsed = parseHandlerSpec(doc({ kind: 'dataWrite', collection, record: '{{body}}' }), 'x');
      expect(parsed.ok, collection).toBe(false);
    }
  });

  it('refuses a record that is neither an object nor a template', () => {
    expect(parseHandlerSpec(doc({ kind: 'dataWrite', collection: 'todos', record: 7 }), 'x').ok).toBe(false);
  });
});

describe('runDataWriteStep', () => {
  it('binds the empty shape and says why on a host with no writer', async () => {
    const step = { kind: 'dataWrite' as const, id: 's', collection: 'todos', record: {} };
    await expect(runDataWriteStep(step, {}, undefined)).resolves.toEqual({
      value: { collection: 'todos', id: null },
      error: 'This runtime has no collection writer',
      status: 501,
    });
  });

  it('refuses a record that did not render to an object', async () => {
    const write = vi.fn();
    const step = { kind: 'dataWrite' as const, id: 's', collection: 'todos', record: '{{body.title}}' };
    const result = await runDataWriteStep(step, 'just text', write);
    expect(result.error).toBe('The record did not render to an object');
    expect(result.status).toBe(400);
    expect(write).not.toHaveBeenCalled();
  });

  it('carries the write port’s own refusal status, or 502 when it names none', async () => {
    const step = { kind: 'dataWrite' as const, id: 's', collection: 'todos', record: {} };
    await expect(runDataWriteStep(step, {}, async () => ({ ok: false, status: 429, error: 'cap' }))).resolves.toMatchObject({ status: 429, error: 'cap' });
    await expect(runDataWriteStep(step, {}, async () => ({ ok: false }))).resolves.toMatchObject({ status: 502 });
  });
});

describe('executeHandler with dataWrite and params', () => {
  it('regression: writes the rendered record, binds the id, and answers with the json status', async () => {
    const parsed = parseHandlerSpec(doc({ kind: 'dataWrite', collection: 'todos', record: { title: '{{body.title}}', list: '{{params.id}}' } }), 'x');
    if (!parsed.ok) throw new Error(parsed.reason);
    const write = vi.fn(async () => ({ ok: true, id: 91 }));
    const run = await executeHandler(
      parsed.spec,
      { body: { title: 'Milk' }, query: {}, headers: {}, project: { id: 7, name: 'p', ingressUrl: '' }, params: { id: 'L1' } },
      deps(write),
    );
    expect(write).toHaveBeenCalledWith({ collection: 'todos', record: { title: 'Milk', list: 'L1' } });
    expect(run.status).toBe(201);
    expect(JSON.parse(run.body)).toEqual({ saved: 91, id: 'L1' });
  });

  it('regression: a refused write answers with the refusal’s status, never the spec’s 201 (M1)', async () => {
    const parsed = parseHandlerSpec(doc({ kind: 'dataWrite', collection: 'todos', record: '{{body}}' }), 'x');
    if (!parsed.ok) throw new Error(parsed.reason);
    const write = vi.fn(async () => ({ ok: false, status: 429, error: 'This form has reached its limit for today.' }));
    const run = await executeHandler(
      parsed.spec,
      { body: { title: 'Milk' }, query: {}, headers: {}, project: { id: 7, name: 'p', ingressUrl: '' }, params: { id: 'L1' } },
      deps(write),
    );
    expect(run.status).toBe(429);
    expect(JSON.parse(run.body)).toEqual({ error: 'This form has reached its limit for today.' });
  });
});

describe('siteCollectionWriter', () => {
  it('regression: writes only to the handler project’s OWN site, through the public endpoint’s submit', async () => {
    site.find.mockResolvedValue({ siteId: 55, subdomain: 'shop', customDomain: null });
    site.submit.mockResolvedValue({ ok: true, recordId: 12, accepted: true, audienceAdded: false });
    const write = siteCollectionWriter({} as never, {} as never, 3, 7);
    await expect(write({ collection: 'todos', record: { title: 'Milk' } })).resolves.toEqual({ ok: true, id: 12 });
    expect(site.find).toHaveBeenCalledWith({}, 3, 7);
    expect(site.submit).toHaveBeenCalledWith(expect.objectContaining({ siteId: 55, tenantId: 3, collectionName: 'todos', body: { title: 'Milk' } }));
  });

  it('regression: obeys the shared limiter — the public endpoint’s 429 is the step’s refusal', async () => {
    site.find.mockResolvedValue({ siteId: 55, subdomain: 'shop', customDomain: null });
    site.submit.mockResolvedValue({ ok: false, status: 429, error: 'This form has reached its limit for today.' });
    const write = siteCollectionWriter({} as never, {} as never, 3, 7);
    await expect(write({ collection: 'todos', record: {} })).resolves.toEqual({ ok: false, status: 429, error: 'This form has reached its limit for today.' });
  });

  it('refuses (404) when the project has no published site', async () => {
    site.find.mockResolvedValue(null);
    const write = siteCollectionWriter({} as never, {} as never, 3, 7);
    await expect(write({ collection: 'todos', record: {} })).resolves.toMatchObject({ ok: false, status: 404 });
    expect(site.submit).not.toHaveBeenCalled();
  });

  it('regression: a handler write keeps the submitter facts a form post records', async () => {
    const meta = vi.fn(async () => ({ ipHash: 'ip#', userAgent: 'UA', referrer: 'https://shop.example/', siteUserId: 4 }));
    const submit = vi.fn(async () => ({ ok: true as const, recordId: 12, accepted: true, audienceAdded: false }));
    const findSite = vi.fn(async () => ({ siteId: 55, subdomain: 'shop', customDomain: null }));
    const request = new Request('https://shop.example/api/todos', { method: 'POST' });
    const write = siteCollectionWriter({} as never, {} as never, 3, 7, request, { findSite, submit, meta } as never);
    await write({ collection: 'srv-todos', record: { title: 'Milk' } });
    expect(meta).toHaveBeenCalledWith({}, {}, request, { siteId: 55, tenantId: 3 });
    expect(submit).toHaveBeenCalledWith(expect.objectContaining({ ipHash: 'ip#', userAgent: 'UA', referrer: 'https://shop.example/', siteUserId: 4 }));
  });
});
