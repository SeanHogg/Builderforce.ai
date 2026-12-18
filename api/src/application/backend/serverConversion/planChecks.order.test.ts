/**
 * Round 5, L6: a converted server answers like the original. Express runs routes in
 * registration order (first match wins); the handler matcher ranks exact before
 * `:param`. Where the two disagree, the route the server never reaches is not converted.
 */
import { describe, expect, it } from 'vitest';
import { matchHandler } from '../routeMatch';
import { registrationOrderConflicts } from './planChecks';
import type { ClassifiedRoute } from './types';

const route = (method: ClassifiedRoute['method'], path: string, line: number, file = 'server.ts'): ClassifiedRoute => ({
  method, path, params: [], file, line, bodyHash: `${line}`, snippet: '',
  outcome: { status: 'needsAgent', reason: 'control-flow', handlerName: `srv-${line}`, sample: { method, path, query: {}, body: {} } },
});
const statusOf = (routes: ClassifiedRoute[]) => routes.map((r) => `${r.method} ${r.path} ${r.outcome.status}`);

describe('registrationOrderConflicts', () => {
  it('regression: `/todos/:id` registered before `/todos/new` — the server answers /todos/new with :id, so /todos/new is not converted', () => {
    const out = registrationOrderConflicts([route('GET', '/api/todos/:id', 3), route('GET', '/api/todos/new', 7)]);
    expect(statusOf(out)).toEqual(['GET /api/todos/:id needsAgent', 'GET /api/todos/new unsupported']);
    expect(out[1]!.outcome).toEqual({ status: 'unsupported', reason: 'route-conflict' });
    // What is left answers /todos/new the way the server did: with the :id handler.
    const left = out.filter((r) => r.outcome.status !== 'unsupported').map((r) => ({ name: r.path, route: r.path.slice(4), method: r.method }));
    expect(matchHandler(left as never, '/todos/new', 'GET')?.route).toBe('/todos/:id');
  });

  it('keeps both when the exact route is registered first — the matcher agrees with the server', () => {
    const out = registrationOrderConflicts([route('GET', '/api/todos/new', 3), route('GET', '/api/todos/:id', 7)]);
    expect(out.every((r) => r.outcome.status === 'needsAgent')).toBe(true);
  });

  it('keeps routes that never overlap: another method, another length, another literal', () => {
    const out = registrationOrderConflicts([
      route('GET', '/api/todos/:id', 3), route('POST', '/api/todos/new', 5),
      route('GET', '/api/todos/new/x', 7), route('GET', '/api/notes/new', 9),
    ]);
    expect(out.every((r) => r.outcome.status === 'needsAgent')).toBe(true);
  });

  it('an ANY route overlaps every method; a pair across files has no known order and is refused (conservative)', () => {
    expect(statusOf(registrationOrderConflicts([route('ANY', '/api/todos/:id', 3), route('GET', '/api/todos/new', 7)]))[1]).toContain('unsupported');
    expect(statusOf(registrationOrderConflicts([route('GET', '/api/todos/new', 3, 'b.ts'), route('GET', '/api/todos/:id', 7, 'a.ts')]))[0]).toContain('unsupported');
  });

  it('regression (round 6, M2): an unknown order refuses BOTH routes of the pair — neither may answer for the other', () => {
    const out = registrationOrderConflicts([route('GET', '/api/todos/new', 3, 'b.ts'), route('GET', '/api/todos/:id', 7, 'a.ts')]);
    expect(out.map((r) => r.outcome)).toEqual([
      { status: 'unsupported', reason: 'route-conflict' },
      { status: 'unsupported', reason: 'route-conflict' },
    ]);
  });

  it('regression (round 6, M2): the MOUNT order decides, not the declaration line', () => {
    // Router of `/:id` (line 3) is declared first but mounted at offset 200, after the `/new` router (line 7) at 100.
    const id: ClassifiedRoute = { ...route('GET', '/api/x/:id', 3), order: [['@root', 0], ['server.ts', 200], ['server.ts', 40]] };
    const neu: ClassifiedRoute = { ...route('GET', '/api/x/new', 7), order: [['@root', 0], ['server.ts', 100], ['server.ts', 80]] };
    expect(registrationOrderConflicts([id, neu]).every((r) => r.outcome.status === 'needsAgent')).toBe(true);
    // Mounted the other way round, `/:id` answers /api/x/new first: /new is refused, /:id kept.
    const late: ClassifiedRoute = { ...neu, order: [['@root', 0], ['server.ts', 300], ['server.ts', 80]] };
    expect(statusOf(registrationOrderConflicts([id, late]))).toEqual(['GET /api/x/:id needsAgent', 'GET /api/x/new unsupported']);
  });

  it('regression (round 6, M2): orders whose first difference is in different files (or roots) are unknown — both refused', () => {
    const health: ClassifiedRoute = { ...route('GET', '/api/health', 4), order: [['@root', 0], ['server.ts', 50]] };
    const id: ClassifiedRoute = { ...route('GET', '/api/:id', 2, 'items.ts'), order: [['@root', 0], ['server.ts', 30], ['items.ts', 10]] };
    // Same root, both first placed in server.ts: known — the mount at 30 precedes /api/health at 50.
    expect(statusOf(registrationOrderConflicts([health, id]))).toEqual(['GET /api/health unsupported', 'GET /api/:id needsAgent']);
    const elsewhere: ClassifiedRoute = { ...id, order: [['@other-root', 0], ['items.ts', 10]] };
    expect(statusOf(registrationOrderConflicts([health, elsewhere]))).toEqual(['GET /api/health unsupported', 'GET /api/:id unsupported']);
  });
});
