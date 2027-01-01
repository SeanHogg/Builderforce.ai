/**
 * A version 3 room against clients that cannot read it, over the real routes, commit and storage (PGlite, the whole schema): what
 * each write path answers (`rejected`), what the board then holds, and what is found in the snapshots once the card is gone.
 */
import { Hono } from 'hono';
import { and, desc, eq } from 'drizzle-orm';
import { beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

/** The workspace of the running test, as the signed-in session and the API key resolve it. */
const workspace = vi.hoisted(() => ({ tenantId: 0, segmentId: '' }));
vi.mock('../middleware/authMiddleware', () => ({
  authMiddleware: async (c: { req: { header(name: string): string | undefined }; set(key: string, value: unknown): void }, next: () => Promise<void>) => {
    c.set('tenantId', Number(c.req.header('x-tenant')));
    c.set('segmentId', workspace.segmentId);
    c.set('userId', c.req.header('x-user'));
    await next();
  },
  requireRole: () => async (_c: unknown, next: () => Promise<void>) => next(),
}));
vi.mock('../../application/publicApi/publicApiAuth', async (original) => ({
  ...(await original<Record<string, unknown>>()), requirePublicApiKey: async () => ({ ok: true, keyId: 'key-1', tenantId: workspace.tenantId }),
}));
vi.mock('../../application/llm/tenantApiKeyService', async (original) => ({
  ...(await original<Record<string, unknown>>()), touchTenantApiKey: async () => undefined,
}));
vi.mock('../../application/schedule/armObjectSchedules', () => ({ armObjectSchedulesFor: async () => undefined }));
vi.setConfig({ hookTimeout: 300_000, testTimeout: 60_000 });

import { rewriteBoardGraph } from '../../application/canvas/rewriteBoardGraph';
import { REMOVED_ROOM_SNAPSHOTS, ROOM_KEPT_CODE } from '../../application/creation/storedRoomGuard';
import { SESSION_MEMBER_KIND, SESSION_OBJECT_KIND } from '../../application/creation/sessionMembers';
import type { Db } from '../../infrastructure/database/connection';
import {
  creationSessionEvents, creationSessionObjects, creationSessions, creationSessionSnapshots, memberships, objects, segments, tenants, users,
} from '../../infrastructure/database/schema';
import { fullSchemaDatabase } from '../../test/pgliteSchema';
import { createCreationSessionRoutes } from './creationSessionRoutes';
import { createPublicCanvasRoutes } from './publicCanvasApiRoutes';

const building = { schemaVersion: 3, layout: 'custom', levels: [{ id: 'up' }], furniture: [] };
const flat = { schemaVersion: 2, layout: 'custom', furniture: [] };

let db: Db;
let app: Hono;
let tenantId: number;
let USER: string;
let SESSION: string;
let ROOM: string;
/** What an answer says about the room it kept. */
let refusal: { objectId: string; code: string };
let n = 0;

beforeAll(async () => {
  db = (await fullSchemaDatabase()).db;
  // neon-http's atomic `batch` has no PGlite twin; the statements are the same, run in order.
  Object.assign(db, { batch: async (statements: Array<PromiseLike<unknown>>) => { for (const statement of statements) await statement; } });
  app = (new Hono().route('/sessions', createCreationSessionRoutes(db) as never).route('/v1', createPublicCanvasRoutes(db) as never)) as unknown as Hono;
});

beforeEach(async () => {
  n += 1;
  [USER, SESSION, ROOM] = [`room-owner-${n}`, crypto.randomUUID(), crypto.randomUUID()];
  refusal = { objectId: ROOM, code: ROOM_KEPT_CODE };
  const [tenant] = await db.insert(tenants).values({ name: 'Rooms', slug: `stored-rooms-${n}` }).returning({ id: tenants.id });
  tenantId = workspace.tenantId = tenant!.id;
  const [segment] = await db.insert(segments).values({ tenantId, displayName: 'Rooms', slug: 'default', isDefault: true }).returning({ id: segments.id });
  workspace.segmentId = segment!.id;
  await db.insert(users).values({ id: USER, email: `${USER}@example.test` });
  await db.insert(creationSessions).values({ id: SESSION, tenantId, segmentId: workspace.segmentId, title: 'HQ' });
  await db.insert(creationSessionObjects).values({ id: ROOM, sessionId: SESSION, kind: 'room', canvasData: {}, content: { title: 'HQ', roomDesign: building } });
  const [object] = await db.insert(objects).values({ tenantId, kind: SESSION_OBJECT_KIND, refId: SESSION, domain: 'canvas' }).returning({ id: objects.id });
  await db.insert(memberships).values({ tenantId, objectId: object!.id, memberKind: SESSION_MEMBER_KIND, memberRef: USER, role: 'owner', state: 'active' });
});

async function send(method: string, path: string, body: unknown, headers: Record<string, string> = {}): Promise<{ status: number; body: any }> {
  const after: Promise<unknown>[] = [];
  const ctx = { waitUntil: (work: Promise<unknown>) => { after.push(work); }, passThroughOnException: () => undefined };
  const res = await app.request(path, {
    method, headers: { 'content-type': 'application/json', 'x-tenant': String(tenantId), 'x-user': USER, ...headers }, body: JSON.stringify(body),
  }, {}, ctx as never);
  await Promise.allSettled(after);
  return { status: res.status, body: await res.json() };
}
const revision = async () => (await db.select({ at: creationSessions.canvasRevision }).from(creationSessions).where(eq(creationSessions.id, SESSION)))[0]!.at;
const save = (cards: unknown[]) => send('PUT', `/sessions/${SESSION}/graph`, { objects: cards, connections: [] });
const command = async (commands: unknown[]) =>
  send('POST', `/sessions/${SESSION}/commands`, { commands }, { 'If-Match': String(await revision()), 'Idempotency-Key': crypto.randomUUID() });
const room = (roomDesign: unknown, title = 'Renamed') => ({ id: ROOM, kind: 'room', canvasData: {}, content: { title, roomDesign } });
const stored = async () => (await db.select({ content: creationSessionObjects.content }).from(creationSessionObjects)
  .where(and(eq(creationSessionObjects.sessionId, SESSION), eq(creationSessionObjects.id, ROOM))))[0]?.content;
const kept = { title: 'Renamed', roomDesign: building };

describe('a version 3 room written by a client that does not declare it', () => {
  it('regression: PUT /graph keeps the room and answers what it refused', async () => {
    expect(await save([room(flat)])).toMatchObject({ status: 200, body: { rejected: [refusal] } });
    expect(await stored()).toEqual(kept);
    const declared = await save([{ ...room(flat), roomSchema: 3 }]);
    expect(declared.status).toBe(200);
    expect(declared.body).not.toHaveProperty('rejected');
    expect(await stored()).toEqual({ title: 'Renamed', roomDesign: flat });
  });

  it('regression: POST /commands names the command that wrote the room', async () => {
    const answer = await command([
      { type: 'object.move', objectId: ROOM, geometry: { x: 4 } },
      { type: 'object.update', objectId: ROOM, content: { title: 'Renamed', roomDesign: flat } },
    ]);
    expect(answer).toMatchObject({ status: 200, body: { rejected: [{ index: 1, ...refusal }] } });
    expect(await stored()).toEqual(kept);
  });

  it('regression: the event of a command batch does not hold the declaration', async () => {
    await command([{ type: 'graph.replace', objects: [{ ...room(flat), roomSchema: 3 }], connections: [] }]);
    await command([{ type: 'object.update', objectId: ROOM, content: { title: 'Again' }, roomSchema: 3 }]);
    const events = await db.select({ payload: creationSessionEvents.payload }).from(creationSessionEvents)
      .where(and(eq(creationSessionEvents.sessionId, SESSION), eq(creationSessionEvents.eventType, 'canvas.commands_applied')));
    expect(events).toHaveLength(2);
    expect(JSON.stringify(events)).not.toContain('roomSchema');
  });

  it('regression: the public PATCH answers the item as stored, with what it refused', async () => {
    const path = `/v1/boards/${SESSION}/items/${ROOM}`;
    const answer = await send('PATCH', path, { content: { title: 'Renamed', roomDesign: flat } });
    expect(answer).toMatchObject({ status: 200, body: { item: { content: kept }, rejected: [refusal] } });
    expect(await stored()).toEqual(kept);
    expect((await send('PATCH', path, { content: { roomDesign: flat }, roomSchema: 3 })).body).not.toHaveProperty('rejected');
  });
});

describe('a version 3 room in a server rewrite', () => {
  const NOTE = crypto.randomUUID();
  const rewrite = (allOrNothing: boolean) => rewriteBoardGraph(db, {} as never, {
    sessionId: SESSION, tenantId, actor: { type: 'agent', ref: 'agent-1', userId: null }, eventType: 'canvas.agent_tool', operation: 'test', allOrNothing,
    edit: (graph) => ({ graph: { objects: [...graph.objects.map((object) => ({ ...object, ...room(flat) })), { id: NOTE, kind: 'sticky', canvasData: {}, content: { title: 'Also' } }], connections: [] }, result: null }),
  });

  it('regression: an all-or-nothing rewrite that would lower the room saves nothing, and another saves the rest', async () => {
    const at = await revision();
    expect(await rewrite(true)).toMatchObject({ status: 'refused', revision: at, refused: [refusal] });
    expect(await revision()).toBe(at);
    expect(await stored()).toEqual({ title: 'HQ', roomDesign: building });
    expect(await rewrite(false)).toMatchObject({ status: 'written', refused: [{ ...refusal, error: expect.stringMatching(/A person must/) }] });
    expect(await revision()).toBe(at + 1);
    expect(await stored()).toEqual(kept);
  });
});

describe('a version 3 room an old client deletes and brings back', () => {
  it('regression: the design comes from the newest snapshot that held it', async () => {
    await save([{ ...room(building, 'First') }]);
    await save([]);
    expect(await stored()).toBeUndefined();
    expect(await save([room(flat)])).toMatchObject({ status: 200, body: { rejected: [refusal] } });
    expect(await stored()).toEqual(kept);
    const [newest] = await db.select({ graph: creationSessionSnapshots.graph }).from(creationSessionSnapshots)
      .where(eq(creationSessionSnapshots.sessionId, SESSION)).orderBy(desc(creationSessionSnapshots.revision)).limit(1);
    expect(newest!.graph).toMatchObject({ objects: [{ id: ROOM, content: kept }] });
  });

  it('regression: the same through object.add and through the public API', async () => {
    await save([room(building, 'First')]);
    await save([]);
    expect((await command([{ type: 'object.add', id: ROOM, kind: 'room', content: { title: 'Renamed', roomDesign: flat } }])).body.rejected).toMatchObject([{ index: 0, ...refusal }]);
    expect(await stored()).toEqual(kept);
    await save([]);
    const added = await send('POST', `/v1/boards/${SESSION}/items`, { id: ROOM, kind: 'room', content: { title: 'Renamed', roomDesign: flat } });
    expect(added).toMatchObject({ status: 201, body: { item: { content: kept }, rejected: [refusal] } });
  });

  it('regression: only the newest snapshots are searched', async () => {
    await save([room(building, 'First')]);
    for (let saved = 1; saved < REMOVED_ROOM_SNAPSHOTS; saved += 1) await save([]);
    expect((await save([room(flat)])).body).toMatchObject({ rejected: [refusal] });
    for (let saved = 0; saved < REMOVED_ROOM_SNAPSHOTS; saved += 1) await save([]);
    expect((await save([room(flat)])).body).not.toHaveProperty('rejected');
    expect(await stored()).toMatchObject({ roomDesign: flat });
  });

  it('a client that declares it may bring the room back lower, and a room the board never held is stored as sent', async () => {
    await save([room(building)]);
    await save([]);
    expect((await save([{ ...room(flat), roomSchema: 3 }])).body).not.toHaveProperty('rejected');
    expect(await stored()).toMatchObject({ roomDesign: flat });
    const other = { ...room(flat), id: crypto.randomUUID() };
    expect((await save([room(flat), other])).body).not.toHaveProperty('rejected');
  });
});
