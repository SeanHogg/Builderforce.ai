/** Every answer that sends a session's preview or its objects, and the copies made of them, through the real routes. Only storage, the board-role lookup and the plan are faked. */
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { tableDb } from '../../../test/tableDb';

const SESSION = '11111111-1111-4111-8111-111111111111';
const TEMPLATE = '33333333-3333-4333-8333-333333333333';
const NOTE = { id: 'a', kind: 'note', x: 0, y: 0, title: 'Plan' };
const PROJECT = { id: 'b', kind: 'project', x: 9, y: 9, title: 'Launch', resourceType: 'project', resourceId: '9' };
const PREVIEW = { objectCount: 2, marks: [['note', 0, 0, 200, 150]], markRefs: [], objects: [NOTE, PROJECT] };

vi.mock('../middleware/authMiddleware', () => ({
  authMiddleware: async (c: any, next: any) => {
    c.set('tenantId', 7);
    c.set('segmentId', '99999999-9999-4999-8999-999999999999');
    c.set('userId', 'ann');
    c.set('role', 'manager');
    await next();
  },
  requireRole: () => async (_c: any, next: any) => next(),
}));
const board = vi.hoisted(() => ({ preview: null as unknown }));
vi.mock('../../application/creation/sessionAccess', async (orig) => {
  const access = async (_db: unknown, id: string) => ({
    role: 'viewer', session: { id, tenantId: 7, segmentId: '99999999-9999-4999-8999-999999999999', status: 'active', canvasRevision: 5, title: 'Budget', viewport: null, preview: board.preview },
  });
  return { ...(await orig<Record<string, unknown>>()), requireSessionRole: access, resolveSessionAccess: access };
});
const made = vi.hoisted(() => ({ boards: [] as Array<{ objects: any[]; connections: any[] }>, apply: vi.fn(), template: vi.fn() }));
vi.mock('../../application/creation/creationGraphWriter', async (orig) => ({
  ...(await orig<Record<string, unknown>>()),
  newCreationSessionStatements: (_db: unknown, input: { objects: any[]; connections: any[] }) => { made.boards.push(input); return []; },
}));
vi.mock('../../application/creation/applyTemplate', () => ({ applyTemplate: made.apply }));
vi.mock('../../application/creation/canvasTemplates', async (orig) => ({ ...(await orig<Record<string, unknown>>()), getCanvasTemplate: made.template }));
vi.mock('../../infrastructure/auth/usageLimitsExemptFlag', () => ({ resolveUsageLimitsExemptFlag: async () => true }));

import { createCreationSessionRoutes } from './creationSessionRoutes';

let rows: Record<string, unknown[]> = {};
let asked: string[] = [];
async function send(path: string, init: RequestInit = {}): Promise<{ status: number; body: any }> {
  const tables = tableDb(rows);
  const db = Object.assign(tables.db as object, { batch: async () => [], execute: async () => ({ rows: [{ count: 0 }] }) }) as never;
  const res = await createCreationSessionRoutes(db).request(path, init, {}, { waitUntil: () => undefined, passThroughOnException: () => undefined, props: {} } as never);
  asked = tables.asked;
  return { status: res.status, body: await res.json() };
}
async function get(path: string): Promise<any> {
  const { status, body } = await send(path);
  expect(status).toBe(200);
  return body;
}

const stored = (id: string, resourceType: string | null, resourceId: string | null) => ({ id, sessionId: SESSION, kind: id === 'a' ? 'note' : 'project', resourceType, resourceId, canvasData: { x: 3, y: 4 }, content: { title: id } });
const titles = (objects: any[]) => objects.map(({ kind, content }) => [kind, content.title]);
const OPEN = [['note', 'a'], ['project', 'b']], CLOSED = [['note', 'a'], ['project', 'Access required']];

beforeEach(() => {
  board.preview = PREVIEW;
  made.boards.length = 0;
  rows = {
    tenants: [{ id: 7 }],
    creation_sessions: [{ id: SESSION, title: 'Budget', preview: PREVIEW }],
    creation_session_objects: [stored('a', null, null), stored('b', 'project', '9')],
    creation_session_snapshots: [{ sessionId: SESSION, revision: 2, label: 'Draft', graph: { objects: [stored('a', null, null), stored('b', 'project', '9')], connections: [] } }],
  };
});

describe('a session\'s preview', () => {
  const answers: Array<[string, string, (body: any) => any]> = [
    ['the list', '/', (body) => body.sessions[0].preview],
    ['a search', '/search?q=budget', (body) => body.sessions[0].preview],
    ['the session itself', `/${SESSION}`, (body) => body.session.preview],
  ];

  it.each(answers)('regression: in %s a viewer receives only what they may read', async (_name, path, previewOf) => {
    expect(previewOf(await get(path))).toEqual({ objectCount: 2, objects: [NOTE] });
    rows.projects = [{ id: 9 }];
    expect(previewOf(await get(path))).toEqual({ objectCount: 2, objects: [NOTE, PROJECT] });
  });

  it('regression: a list asks nothing about objects where no preview names one that stands for a resource', async () => {
    rows.creation_sessions = [{ id: SESSION, title: 'Budget', preview: { objectCount: 1, objects: [NOTE] } }];
    await get('/');
    expect(asked).toEqual(['creation_sessions']);
  });

  it('regression: the preview built for one viewer has no marks, and shows where something they may not open stands', async () => {
    const { preview } = await get(`/${SESSION}/preview`);
    expect(preview).toMatchObject({ objectCount: 2, objects: [{ kind: 'note' }, { kind: 'project', title: 'Access required', x: 3, y: 4 }] });
    expect(preview).not.toHaveProperty('marks');
    expect(preview).not.toHaveProperty('markRefs');
  });
});

describe('a session\'s objects', () => {
  const answers: Array<[string, () => Promise<any[]>]> = [
    ['the session itself', async () => (await get(`/${SESSION}`)).objects],
    ['a stored revision', async () => (await get(`/${SESSION}/history/2`)).graph.objects],
    ['a copy', async () => {
      expect((await send(`/${SESSION}/duplicate`, { method: 'POST' })).status).toBe(201);
      return made.boards.at(-1)!.objects;
    }],
  ];

  it.each(answers)('regression: in %s a viewer receives what they may read, and a placeholder for the rest', async (_name, objectsOf) => {
    const closed = await objectsOf();
    expect(titles(closed)).toEqual(CLOSED);
    expect(closed[1]).toMatchObject({ resourceId: null, canvasData: { x: 3, y: 4 }, content: { redacted: true } });
    rows.projects = [{ id: 9 }];
    expect(titles(await objectsOf())).toEqual(OPEN);
  });

  it('a stored revision comes with everything else it was stored with', async () => {
    expect(await get(`/${SESSION}/history/2`)).toMatchObject({ revision: 2, label: 'Draft', graph: { connections: [] } });
  });
});

describe('a template put onto a board', () => {
  const apply = (revision = 5) => send(`/${SESSION}/templates/${TEMPLATE}/apply`, { method: 'POST', headers: { 'If-Match': String(revision) } });
  beforeEach(() => {
    made.apply.mockReset().mockResolvedValue({ kind: 'applied', revision: 6, objectIds: ['x'] });
    made.template.mockReset().mockResolvedValue({ id: TEMPLATE, graph: { objects: [], connections: [] } });
  });

  it('is answered with the revision it left and the objects it added', async () => {
    expect(await apply()).toEqual({ status: 201, body: { revision: 6, objectIds: ['x'] } });
    expect(made.apply.mock.calls[0]![2]).toMatchObject({ session: { id: SESSION }, userId: 'ann', template: { id: TEMPLATE, objects: [], connections: [] } });
  });

  it('is refused on a board that has changed, or for what is on it already or is not the person\'s to use', async () => {
    expect(await apply(4)).toMatchObject({ status: 409, body: { code: 'REVISION_CONFLICT', revision: 5 } });
    expect(made.apply).not.toHaveBeenCalled();
    made.apply.mockResolvedValueOnce({ kind: 'duplicate' });
    expect(await apply()).toMatchObject({ status: 409, body: { code: 'DUPLICATE_RESOURCE' } });
    made.apply.mockResolvedValueOnce({ kind: 'denied', why: 'A Project is unavailable' });
    expect(await apply()).toEqual({ status: 403, body: { error: 'A Project is unavailable', code: 'RESOURCE_ACCESS_DENIED' } });
  });
});
