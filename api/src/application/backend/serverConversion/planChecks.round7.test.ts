/**
 * Round 7 plan checks.
 *   M1: a TERMINAL registration (a `use` fallback, `app.get('*', …)`) answers first on the
 *       real server, so a converted route it covers that registers after it is dead there.
 *   M2: on a handler collision the FIRST REGISTERED route keeps the handler, not the
 *       alphabetically first (routes arrive sorted by path).
 */
import { describe, expect, it } from 'vitest';
import { dedupeRoutes, registrationOrderConflicts, terminalCovers } from './planChecks';
import type { ClassifiedRoute } from './types';

const agentRoute = (method: ClassifiedRoute['method'], path: string, line: number, handlerName = `srv-${line}`): ClassifiedRoute => ({
  method, path, params: [], file: 'server.ts', line, bodyHash: `${line}`, snippet: '',
  outcome: { status: 'needsAgent', reason: 'control-flow', handlerName, sample: { method, path, query: {}, body: {} } },
});
/** `app.use((req, res) => res.sendFile(index))`: ANY /*, never converted, answers everything. */
const fallback = (line: number, path = '/*'): ClassifiedRoute => ({
  method: 'ANY', path, params: [], file: 'server.ts', line, bodyHash: `f${line}`, snippet: '',
  outcome: { status: 'unsupported', reason: 'path-pattern' }, terminal: true,
});
const statusOf = (routes: ClassifiedRoute[]) => routes.map((r) => `${r.method} ${r.path} ${r.outcome.status}`);

describe('terminalCovers', () => {
  it('a wildcard covers everything under its literal prefix; literals and params match one segment', () => {
    expect(terminalCovers('/*', '/api/x')).toBe(true);
    expect(terminalCovers('/api/*', '/api/x/y')).toBe(true);
    expect(terminalCovers('/api/*', '/other/x')).toBe(false);
    expect(terminalCovers('/api/:id', '/api/x')).toBe(true);
    expect(terminalCovers('/api/x', '/api/:id')).toBe(true);
    expect(terminalCovers('/api/x', '/api/x/y')).toBe(false);
    expect(terminalCovers('(dynamic)', '/api/x')).toBe(false);
  });
});

describe('registrationOrderConflicts — terminal registrations (M1)', () => {
  it('regression: `app.get(\'/api/x\')` registered AFTER `app.use((req, res) => sendFile)` is refused — it is dead on the server', () => {
    const out = registrationOrderConflicts([fallback(3), agentRoute('GET', '/api/x', 7)]);
    expect(statusOf(out)).toEqual(['ANY /* unsupported', 'GET /api/x unsupported']);
    expect(out[1]!.outcome).toEqual({ status: 'unsupported', reason: 'route-conflict' });
  });

  it('regression: registered BEFORE the fallback, the route is kept — the server reaches it first', () => {
    const out = registrationOrderConflicts([fallback(9), agentRoute('GET', '/api/x', 2)]);
    expect(statusOf(out)).toEqual(['ANY /* unsupported', 'GET /api/x needsAgent']);
    // The fallback itself stays exactly as it was: counted for ordering only, never un-refused.
    expect(out[0]!.outcome).toEqual({ status: 'unsupported', reason: 'path-pattern' });
  });

  it('a terminal `/api/*` refuses only what it covers; another method of a GET fallback is untouched', () => {
    const getAll: ClassifiedRoute = { ...fallback(3, '/api/*'), method: 'GET' };
    const out = registrationOrderConflicts([getAll, agentRoute('GET', '/api/x', 5), agentRoute('POST', '/api/x', 6), agentRoute('GET', '/other', 7)]);
    expect(statusOf(out).slice(1)).toEqual(['GET /api/x unsupported', 'POST /api/x needsAgent', 'GET /other needsAgent']);
  });

  it('an unsupported route that is NOT terminal never refuses anything', () => {
    const notTerminal: ClassifiedRoute = { ...fallback(3), terminal: false };
    expect(statusOf(registrationOrderConflicts([notTerminal, agentRoute('GET', '/api/x', 7)]))[1]).toBe('GET /api/x needsAgent');
  });
});

describe('dedupeRoutes — first REGISTERED keeps the handler (M2)', () => {
  it('regression: `/items/:slug` registered before `/items/:id` keeps the handler; `:id` is the route-conflict', () => {
    // Sorted by path, `:id` arrives first — but the server registered `:slug` first (line 3).
    const out = dedupeRoutes([agentRoute('GET', '/api/items/:id', 7, 'srv-id'), agentRoute('GET', '/api/items/:slug', 3, 'srv-slug')]);
    expect(out[0]!.outcome).toEqual({ status: 'unsupported', reason: 'route-conflict' });
    expect(out[1]!.outcome).toMatchObject({ status: 'needsAgent', handlerName: 'srv-slug' });
  });

  it('refuses both routes where the registration order is unknown (different files)', () => {
    const a = { ...agentRoute('GET', '/api/items/:id', 7, 'srv-id'), file: 'a.ts' };
    const b = { ...agentRoute('GET', '/api/items/:slug', 3, 'srv-slug'), file: 'b.ts' };
    const out = dedupeRoutes([a, b]);
    expect(out[0]!.outcome).toEqual({ status: 'unsupported', reason: 'route-conflict' });
    expect(out[1]!.outcome).toEqual({ status: 'unsupported', reason: 'route-conflict' });
  });

  it('the mount order decides when both routes carry one', () => {
    const id: ClassifiedRoute = { ...agentRoute('GET', '/api/items/:id', 3, 'srv-id'), order: [['@root', 0], ['server.ts', 200]] };
    const slug: ClassifiedRoute = { ...agentRoute('GET', '/api/items/:slug', 7, 'srv-slug'), order: [['@root', 0], ['server.ts', 100]] };
    expect(dedupeRoutes([id, slug]).map((r) => r.outcome.status)).toEqual(['unsupported', 'needsAgent']);
  });
});
