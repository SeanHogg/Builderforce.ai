import { describe, expect, it } from 'vitest';
import { validateProposal, validateRuleRoute } from './validateProposal';
import type { ClassifiedRoute } from './types';

const SAMPLE = { method: 'GET', path: '/report/sample-id', query: {}, body: {} };

const route: ClassifiedRoute = {
  method: 'GET',
  path: '/api/report/:id',
  params: ['id'],
  file: 'server.ts',
  line: 9,
  bodyHash: 'h9',
  snippet: "app.get('/api/report/:id', …)",
  outcome: {
    status: 'needsAgent',
    reason: 'computation',
    handlerName: 'srv-get-report-id',
    sample: { method: 'GET', path: '/report/sample-id', query: {}, body: {} },
  },
};

const proposal = (over: Record<string, unknown> = {}) => ({
  name: 'srv-get-report-id',
  route: '/report/:id',
  method: 'GET',
  verify: 'none',
  steps: [{ kind: 'data', id: 'rows', collection: 'srv-reports', matchField: 'ref', matchValue: '{{params.id}}' }],
  respond: { kind: 'text', contentType: 'application/json; charset=utf-8', text: '{{steps.rows.records}}' },
  source: { file: 'server.ts', line: 9, bodyHash: 'h9', by: 'agent' },
  ...over,
});

describe('validateProposal', () => {
  it('passes a proposal that parses, claims its route and survives the contract run', async () => {
    const verdict = await validateProposal(proposal(), route);
    expect(verdict.ok).toBe(true);
  });

  it('regression: an invalid agent proposal never passes — unparseable, wrong route, stale, or failing its run', async () => {
    const cases: Array<[string, unknown]> = [
      ['not an object', ['nope']],
      ['no verify', proposal({ verify: undefined })],
      ['another route', proposal({ route: '/admin' })],
      ['another method', proposal({ method: 'DELETE' })],
      ['older source', proposal({ source: { file: 'server.ts', line: 9, bodyHash: 'old', by: 'agent' } })],
      // The record renders to a string, so the dataWrite step fails its contract run.
      ['failing run', proposal({ method: 'GET', steps: [{ kind: 'dataWrite', id: 'w', collection: 'srv-reports', record: '{{params.id}}' }] })],
    ];
    for (const [label, raw] of cases) {
      const verdict = await validateProposal(raw, route);
      expect(verdict.ok, label).toBe(false);
    }
  });

  it('regression: a proposal may use only srv- collections and no entity step', async () => {
    const cases: Array<[string, unknown, string]> = [
      ['read of a site collection', proposal({ steps: [{ kind: 'data', id: 'rows', collection: 'signups' }] }), 'collection signups'],
      ['write to a site collection', proposal({ method: 'GET', steps: [{ kind: 'dataWrite', id: 'w', collection: 'signups', record: { a: '{{params.id}}' } }] }), 'collection signups'],
      ['workspace domain data', proposal({ steps: [{ kind: 'entity', id: 'people', domain: 'hiring', objectKind: 'candidate' }] }), 'workspace domain data'],
    ];
    for (const [label, raw, reason] of cases) {
      const verdict = await validateProposal(raw, route);
      expect(verdict.ok, label).toBe(false);
      expect(verdict.ok ? '' : verdict.reason, label).toContain(reason);
    }
  });

  it('refuses a proposal for a route the rules already convert', async () => {
    const ruled: ClassifiedRoute = { ...route, outcome: { status: 'rule', handlerName: 'srv-get-report-id', document: {}, sample: SAMPLE } };
    expect((await validateProposal(proposal(), ruled)).ok).toBe(false);
  });
});

describe('validateRuleRoute', () => {
  const ruled = (document: Record<string, unknown>): ClassifiedRoute =>
    ({ ...route, outcome: { status: 'rule', handlerName: 'srv-get-report-id', document, sample: SAMPLE } });

  it('keeps a rule document that parses and passes its contract run', async () => {
    const good = ruled({ ...proposal(), source: undefined });
    expect(await validateRuleRoute(good)).toBe(good);
  });

  it('regression: a rule document the ingress would refuse goes to the agent instead (M8)', async () => {
    const duplicateSteps = ruled({
      ...proposal(),
      steps: [
        { kind: 'data', id: 'rows', collection: 'srv-reports', matchField: 'ref', matchValue: '{{params.id}}' },
        { kind: 'data', id: 'rows', collection: 'srv-reports', matchField: 'ref', matchValue: '{{params.id}}' },
      ],
    });
    expect((await validateRuleRoute(duplicateSteps)).outcome).toEqual({
      status: 'needsAgent', reason: 'computation', handlerName: 'srv-get-report-id', sample: SAMPLE,
    });
    expect((await validateRuleRoute(ruled({ name: 'srv-get-report-id' }))).outcome.status).toBe('needsAgent');
  });
});
