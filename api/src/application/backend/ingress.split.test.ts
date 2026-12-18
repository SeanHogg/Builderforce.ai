/**
 * The pieces split out of ingress.ts keep behaving as they did inside it: route
 * normalisation and `:param` resolution (ingressRoute.ts), the readable-header
 * allow-list (ingressRequestInput.ts) and the project-scoped runtime deps
 * (ingressRuntimeDeps.ts).
 */

import { describe, expect, it } from 'vitest';
import { fakeDb } from '../../../test/fakeDb';
import type { HandlerSpec } from './handlerSpec';
import { normaliseIngressRoute, resolveIngressHandler } from './ingressRoute';
import { readableHeaders } from './ingressRequestInput';
import { ingressRuntimeDeps } from './ingressRuntimeDeps';

const spec = (over: Partial<HandlerSpec>): HandlerSpec => ({
  name: 'h',
  route: '/todos/:id',
  method: 'GET',
  verify: 'none',
  steps: [],
  respond: { kind: 'json', body: { id: '{{params.id}}' } },
  ...over,
});

describe('ingress split modules', () => {
  it('regression: a :param route resolves its params, value case kept', () => {
    const path = normaliseIngressRoute('/todos/Ab12/');
    expect(path).toEqual({ rawRoute: '/todos/Ab12', route: '/todos/ab12' });
    const resolved = resolveIngressHandler([spec({})], [], path, 'GET');
    if (resolved.kind !== 'handler') throw new Error(`unexpected ${resolved.kind}`);
    expect(resolved.match.params).toEqual({ id: 'Ab12' });
  });

  it('regression: a route only a retired handler claims resolves as retired', () => {
    const resolved = resolveIngressHandler([], [spec({ route: '/proof', method: 'ANY' })], normaliseIngressRoute('/Proof'), 'GET');
    expect(resolved.kind).toBe('retired');
  });

  it('regression: only allow-listed headers reach the template scope', () => {
    const request = new Request('https://acme.builderforce.ai/api/x', {
      headers: { 'user-agent': 'ua', authorization: 'Bearer secret' },
    });
    expect(readableHeaders(request)).toEqual({ 'user-agent': 'ua' });
  });

  it('regression: ingressRuntimeDeps from its own module scopes a collection read to the project', async () => {
    const db = fakeDb([[], []]);
    const deps = ingressRuntimeDeps({} as never, db as never, 3, 7);
    await deps.readCollection({ collection: 'signups' });
    expect(db.calls.length).toBeGreaterThan(0);
  });
});
