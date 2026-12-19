import { expect, it } from 'vitest';
import { outOfScopeStep, validateProposal } from './validateProposal';
import type { ClassifiedRoute } from './types';
import type { HandlerSpec } from '../handlerSpec';
import { MAX_EXECUTED_STEPS } from '../handlerRuntime';

const sample = { path: '/lookup', method: 'GET', query: { name: 'contacts' }, body: {} };
const route: ClassifiedRoute = {
  method: 'GET', path: '/api/lookup', params: [], file: 'app.js', line: 1, snippet: '', bodyHash: 'lookup',
  outcome: { status: 'needsAgent', handlerName: 'srv-lookup', reason: 'computation', sample },
};

it('regression: proposals cannot query hidden email fields directly or through a template', async () => {
  for (const matchField of ['contactEmail', 'user_e-mail', '{{query.name}}', 'slug']) {
    const verdict = await validateProposal({
      name: 'srv-lookup', route: sample.path, method: sample.method, verify: 'none',
      steps: [{ kind: 'data', id: 'lookup', collection: 'srv-items', matchField, matchValue: 'sample' }],
      respond: { kind: 'json', body: {} }, source: { bodyHash: route.bodyHash },
    }, route);
    expect(verdict.ok, matchField).toBe(matchField === 'slug');
  }
});

it('regression: a write past the execution budget cannot pass the proposal contract', async () => {
  const steps = Array.from({ length: MAX_EXECUTED_STEPS }, (_, i) => ({ kind: 'set', id: 's' + i, value: 'ok' }));
  const result = await validateProposal({
    name: 'srv-lookup', route: sample.path, method: sample.method, verify: 'none',
    steps: [...steps, { kind: 'dataWrite', id: 'save', collection: 'srv-items', record: { ok: true } }],
    respond: { kind: 'json', status: 201, body: {} }, source: { bodyHash: route.bodyHash },
  }, route);
  expect(result).toMatchObject({ ok: false, reason: expect.stringContaining('Step budget') });
});

it.each(['data', 'dataWrite'])('regression: %s requires a canonical literal conversion collection', async (kind) => {
  for (const collection of ['srv-', 'srv-{{query.name}}', 'srv-My_List', 'srv--x', 'srv-items']) {
    const steps = [{ kind, collection, id: 'lookup', ...(kind === 'dataWrite' ? { record: { ok: true } } : {}) }];
    const valid = collection === 'srv-items';
    expect(outOfScopeStep({ steps } as HandlerSpec) === null, collection).toBe(valid);
    const verdict = await validateProposal({
      name: 'srv-lookup', route: sample.path, method: sample.method, verify: 'none', steps,
      respond: { kind: 'json', body: {} }, source: { bodyHash: route.bodyHash },
    }, route);
    expect(verdict.ok, collection).toBe(valid);
  }
});
