/** Sessions as areas on the World's ground, on real Postgres (PGlite, the whole schema): who sees what, and that no two share ground. */
import { eq } from 'drizzle-orm';
import { beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  DESIGN_LAYOUT, ISLAND, WORLD_BOUNDS, areasOverlap, fixedSites, isPlacedArea, nearestSpotOn, refusalOn, worldThingId,
  type GroundObstacle, type PlacedSessionArea, type SessionArea, type WorldLayout,
} from '@builderforce/creation-canvas-contract';
import { MOVED_TOWN_CASE } from '@builderforce/creation-canvas-contract/testing';
import { RUN_SILENT_AFTER_MS } from '../../application/canvas/agents/runs/sessionAgentRunModel';
import { SESSION_MEMBER_KIND, SESSION_OBJECT_KIND } from '../../application/creation/sessionMembers';
import type { WorldGround, WorldSessionStore } from '../../application/creation/worldSessions';
import { CANVAS_EDIT_ACTION } from '../../domain/approval/canvasEditApproval';
import { openWorldGround } from '../../test/openWorldGround';
import { fullSchemaDatabase } from '../../test/pgliteSchema';
import type { Db } from '../database/connection';
import { approvals, creationSessions, memberships, objects, runs, segments, tenants, users } from '../database/schema';
import { createWorldLayoutStore } from './WorldLayoutRepository';
import { createWorldSessionStore, WORLD_SESSIONS_MAX } from './WorldSessionRepository';

vi.setConfig({ hookTimeout: 300_000, testTimeout: 60_000 });

const NOW = new Date('2027-01-01T12:00:00.000Z');
/** A strip of open ground; `at` counts from its west end. */
const OPEN = openWorldGround(104, 10);
const at = (x: number): PlacedSessionArea => ({ x: OPEN.x + x, y: OPEN.y, w: 14, h: 10, hue: 200 });
const DAY_ONE = Date.UTC(2026, 11, 1);

let db: Db;
let store: WorldSessionStore;
let ground: WorldGround;
let ann: string;
let bob: string;
let n = 0;

beforeAll(async () => {
  db = (await fullSchemaDatabase()).db;
  store = createWorldSessionStore(db);
});

async function newGround(tenantId: number, slug: string): Promise<WorldGround> {
  const [segment] = await db.insert(segments).values({ tenantId, displayName: slug, slug }).returning({ id: segments.id });
  return { tenantId, segmentId: segment!.id };
}
async function newTenant(name: string): Promise<number> {
  const [tenant] = await db.insert(tenants).values({ name, slug: `world-ground-${name}-${n}` }).returning({ id: tenants.id });
  return tenant!.id;
}

beforeEach(async () => {
  n += 1;
  [ann, bob] = [`ann-ground-${n}`, `bob-ground-${n}`];
  await db.insert(users).values([ann, bob].map((id) => ({ id, email: `${id}@example.test` })));
  ground = await newGround(await newTenant('main'), 'main');
});

interface SessionSeed { members?: Record<string, string>; on?: WorldGround; area?: SessionArea; status?: string; preview?: unknown; day?: number }
async function session(title: string, { members = { [ann]: 'owner' }, on = ground, area, status = 'active', preview, day = 0 }: SessionSeed = {}) {
  const id = crypto.randomUUID();
  await db.insert(creationSessions).values({
    id, title, status, tenantId: on.tenantId, segmentId: on.segmentId, createdAt: new Date(DAY_ONE + day * 86_400_000),
    ...(area && { worldArea: area }), ...(preview !== undefined && { preview }),
  });
  const [object] = await db.insert(objects).values({ tenantId: on.tenantId, kind: SESSION_OBJECT_KIND, refId: id, domain: 'canvas' }).returning({ id: objects.id });
  const seats = Object.entries(members).map(([memberRef, role]) => ({
    tenantId: on.tenantId, objectId: object!.id, memberKind: SESSION_MEMBER_KIND, memberRef, role, state: 'active',
  }));
  if (seats.length > 0) await db.insert(memberships).values(seats);
  return { id, objectId: object!.id };
}
const row = async (id: string) => (await db.select().from(creationSessions).where(eq(creationSessions.id, id)))[0]!;
const place = (sessionId: string, area: SessionArea | null, userId = ann) => store.place(ground, { sessionId, userId, area });

describe('placing a session', () => {
  it('regression: an area on ground another session stands on is refused, and nothing is stored', async () => {
    const budget = await session('Budget', { area: at(0) });
    const launch = await session('Launch');
    expect(await place(launch.id, at(13))).toEqual({ kind: 'overlap', blocking: { id: budget.id, title: 'Budget' } });
    expect((await row(launch.id)).worldArea).toBeNull();
    expect(await place(launch.id, at(14))).toEqual({ kind: 'placed' });
    expect((await row(launch.id)).worldArea).toEqual(at(14));
  });

  it('regression: of two placements made at once on the same ground, one is stored', async () => {
    const [one, two] = [await session('One'), await session('Two')];
    const results = await Promise.all([place(one.id, at(0)), place(two.id, at(5))]);
    expect(results.map(({ kind }) => kind).sort()).toEqual(['overlap', 'placed']);
    const stored = [await row(one.id), await row(two.id)].filter(({ worldArea }) => worldArea !== null);
    expect(stored).toHaveLength(1);
  });

  it('a session in the way that the person is not in is not named', async () => {
    await session('Salaries', { members: { [bob]: 'owner' }, area: at(0) });
    const launch = await session('Launch');
    const refused = await place(launch.id, at(1));
    expect(refused).toEqual({ kind: 'overlap', blocking: null });
    expect(JSON.stringify(refused)).not.toContain('Salaries');
  });

  it('a session moves over its own ground, leaves it, and can go back to never placed', async () => {
    const { id } = await session('Budget', { area: at(0) });
    expect(await place(id, at(3))).toEqual({ kind: 'placed' });
    expect(await place(id, { off: true })).toEqual({ kind: 'placed' });
    expect((await row(id)).worldArea).toEqual({ off: true });
    const next = await session('Launch');
    expect(await place(next.id, at(3))).toEqual({ kind: 'placed' });
    expect(await place(id, null)).toEqual({ kind: 'placed' });
    expect((await row(id)).worldArea).toBeNull();
  });

  it('only active, placed sessions of the same workspace and segment stand in the way', async () => {
    await session('Archived', { area: at(0), status: 'archived' });
    await session('Never placed');
    await session('Taken off', { area: { off: true } });
    await session('Other segment', { area: at(0), on: await newGround(ground.tenantId, 'second') });
    await session('Other workspace', { area: at(0), on: await newGround(await newTenant('other'), 'main') });
    const { id } = await session('Launch');
    expect(await place(id, at(0))).toEqual({ kind: 'placed' });
  });

  it('a session that is archived, or of another workspace, is not placed', async () => {
    const archived = await session('Archived', { status: 'archived' });
    const elsewhere = await session('Elsewhere', { on: await newGround(await newTenant('other'), 'main') });
    for (const { id } of [archived, elsewhere]) {
      expect(await place(id, at(0))).toEqual({ kind: 'missing' });
      expect((await row(id)).worldArea).toBeNull();
    }
  });

  it('regression: moving a session is no activity in it', async () => {
    const { id } = await session('Budget');
    const before = await row(id);
    await place(id, at(0));
    expect(await row(id)).toEqual({ ...before, worldArea: at(0) });
  });
});

describe('ground that is not open', () => {
  const small = (x: number, y: number): SessionArea => ({ x, y, w: 6, h: 5, hue: 200 });
  const siteOf = (id: string) => fixedSites().find((one) => one.id === id)!;
  /** Make Town, moved to the west end of the strip. */
  const townMoved = (): WorldLayout => {
    const { w, h } = siteOf('make').rect;
    return { ...DESIGN_LAYOUT, things: { [worldThingId('town', 'make')]: { x: OPEN.x + 7, z: OPEN.y + 5, w, d: h } } };
  };

  it.each([['make', 'town'], ['account', 'town'], ['hq', 'hq'], ['kiosks', 'kiosks'], ['city-west', 'city'], ['city-east', 'city'], ['city-north', 'city']])(
    'regression: on %s a placement is refused with what stands there, and nothing is stored', async (id, site) => {
      const budget = await session('Budget'), { rect } = siteOf(id);
      expect(await place(budget.id, small(rect.x, rect.y))).toEqual({ kind: 'notOpen', why: { reason: 'site', id, site } });
      expect((await row(budget.id)).worldArea).toBeNull();
    });

  it('regression: in the water and past the edge it is refused too', async () => {
    const { id } = await session('Budget'), { x, y, w } = WORLD_BOUNDS;
    // The corners of the bounds are sea.
    expect(await place(id, small(x + 1, y + 1))).toEqual({ kind: 'notOpen', why: { reason: 'water' } });
    expect(await place(id, small(x + w, y + 1))).toEqual({ kind: 'notOpen', why: { reason: 'edge' } });
    expect((await row(id)).worldArea).toBeNull();
  });

  it('regression: a town that was moved is in the way where it stands now, and not where it stood', async () => {
    const { id } = await session('Budget'), { rect } = siteOf('make');
    await createWorldLayoutStore(db).change(ground, ann, () => ({ keep: townMoved(), answer: null }));
    expect(await place(id, at(0))).toEqual({ kind: 'notOpen', why: { reason: 'site', id: 'make', site: 'town' } });
    expect(await place(id, small(rect.x + 2, rect.y + 2))).toEqual({ kind: 'placed' });
  });

  describe('under a session, since a town was moved onto it', () => {
    const { layout, shut, next, shown, freeStrip, onShown } = MOVED_TOWN_CASE;
    /** `of`: who is in the session the town was moved onto. */
    const laidOut = async (of: string) => {
      const first = await session('Shut', { area: shut, members: { [of]: 'owner' } });
      await session('Next', { area: next, day: 1 });
      await createWorldLayoutStore(db).change(ground, ann, () => ({ keep: layout, answer: null }));
      return { first, moving: await session('Budget', { day: 2 }) };
    };

    it('regression: a move onto the free strip beside the town is accepted, and what is stored of the other session stays', async () => {
      const { first, moving } = await laidOut(ann);
      expect(await place(moving.id, freeStrip)).toEqual({ kind: 'placed' });
      expect((await row(first.id)).worldArea).toEqual(shut);
    });

    it('regression: a move onto the place where that session is shown is refused, with its name only for who is in it', async () => {
      const { first, moving } = await laidOut(ann);
      expect(await place(moving.id, onShown)).toEqual({ kind: 'overlap', blocking: { id: first.id, title: 'Shut' } });
      expect((await row(moving.id)).worldArea).toBeNull();
    });

    it('regression: for somebody who is not in it that place is taken too, and unnamed', async () => {
      const { moving } = await laidOut(bob);
      expect(await place(moving.id, onShown)).toEqual({ kind: 'overlap', blocking: null });
      const { x, y, w, h } = shown;
      expect(await store.takenByOthers(ground, ann)).toEqual([{ x, y, w, h }]);
    });

    it('regression: whoever lays out the World is told of the ground it is shown on', async () => {
      await laidOut(ann);
      const seen = await createWorldLayoutStore(db).change(ground, ann, (_stored, sessions) => ({ keep: null, answer: sessions }));
      expect(seen).toHaveLength(2);
      expect(seen).toEqual(expect.arrayContaining([shown, next]));
    });
  });

  it('regression: of a town that is moved and a session that is placed on the same ground at once, one is stored', async () => {
    const { id } = await session('Budget');
    const [town, placed] = await Promise.all([
      createWorldLayoutStore(db).change(ground, ann, (_stored, sessions) => (sessions.length > 0 ? { keep: null, answer: 'refused' } : { keep: townMoved(), answer: 'moved' })),
      place(id, at(0)),
    ]);
    expect([town, placed.kind]).toEqual(town === 'moved' ? ['moved', 'notOpen'] : ['refused', 'placed']);
  });
});

describe('an area that comes along with a draft', () => {
  const open = { ...at(0), hue: 20 };
  const carry = (sessionId: string, area: SessionArea) => store.place(ground, { sessionId, userId: ann, area, carried: true });

  it('regression: stands where it stood when that is free, else on the nearest free ground, in its own colour', async () => {
    const [first, second] = [await session('First'), await session('Second')];
    expect(await carry(first.id, open)).toEqual({ kind: 'placed', area: open });
    const moved = await carry(second.id, open);
    if (moved.kind !== 'placed' || !isPlacedArea(moved.area)) throw new Error('it was given no place');
    expect(moved.area).toMatchObject({ w: 14, h: 10, hue: 20 });
    expect(areasOverlap(moved.area, open)).toBe(false);
    expect(refusalOn(ISLAND.facts, moved.area, fixedSites())).toBeNull();
    expect((await row(second.id)).worldArea).toEqual(moved.area);
  });

  it('regression: a session that has a place by now keeps it', async () => {
    const { id } = await session('Budget', { area: at(90) });
    expect(await carry(id, open)).toEqual({ kind: 'placed', area: at(90) });
    expect((await row(id)).worldArea).toEqual(at(90));
  });

  it('one taken off the ground stays off it', async () => {
    const { id } = await session('Budget');
    expect(await carry(id, { off: true })).toEqual({ kind: 'placed', area: { off: true } });
    expect((await row(id)).worldArea).toEqual({ off: true });
  });

  it('is not placed where nothing is free, nor for a session that is gone', async () => {
    const { id } = await session('Budget'), archived = await session('Archived', { status: 'archived' });
    // All open ground is under sessions, the large stretches first: an area on closed ground would be in nobody's way.
    const obstacles: GroundObstacle[] = [...fixedSites()];
    for (const size of [{ w: 47, h: 31 }, { w: 23, h: 19 }, { w: open.w, h: open.h }]) {
      for (let area = nearestSpotOn(ISLAND, { ...open, ...size }, obstacles); area; area = nearestSpotOn(ISLAND, { ...open, ...size }, obstacles)) {
        obstacles.push({ id: `part:${obstacles.length}`, name: null, rect: area });
        await session('Part', { area });
      }
    }
    expect(await carry(id, open)).toEqual({ kind: 'full' });
    expect((await row(id)).worldArea).toBeNull();
    expect(await carry(archived.id, open)).toEqual({ kind: 'missing' });
  });
});

describe('the placement lock', () => {
  it('regression: the session\'s row is locked, then the ground, before it is read, in the transaction that writes', async () => {
    const steps: string[] = [];
    /** A statement, noted when it is sent. */
    const answer = (step: string, rows: unknown[]) => {
      const sent = { step, rows }, chain: Record<string, unknown> = {};
      for (const method of ['from', 'set', 'where', 'limit', 'returning']) chain[method] = () => chain;
      chain.for = (strength: string) => { Object.assign(sent, { step: `lock the session for ${strength}`, rows: [{ area: null }] }); return chain; };
      chain.then = (resolve: (value: unknown) => void) => { steps.push(sent.step); resolve(sent.rows); };
      return chain;
    };
    const tx = {
      execute: async () => { steps.push('lock the ground'); return { rows: [] }; },
      select: () => answer('read', []),
      update: () => answer('write', [{ id: 's' }]),
    };
    // Nothing but a transaction can be asked of it, so a statement outside one fails.
    const double = {
      transaction: async (work: (handle: unknown) => Promise<unknown>) => {
        steps.push('begin');
        const done = await work(tx);
        steps.push('commit');
        return done;
      },
    } as unknown as Db;
    expect(await createWorldSessionStore(double).place(ground, { sessionId: 's', userId: ann, area: at(0) })).toEqual({ kind: 'placed' });
    // The ground is read as what the workspace laid out, and then its sessions.
    expect(steps).toEqual(['begin', 'lock the session for update', 'lock the ground', 'read', 'read', 'write', 'commit']);
  });
});

describe('what a World lists', () => {
  it('the person\'s active sessions, oldest first, with their role', async () => {
    const second = await session('Second', { members: { [ann]: 'viewer' }, day: 2 });
    const first = await session('First', { area: at(0), day: 1, preview: { objectCount: 3, objects: [{ x: 1, y: 2 }] } });
    await session('Bob\'s', { members: { [bob]: 'owner' } });
    await session('Archived', { status: 'archived' });
    await session('Other segment', { on: await newGround(ground.tenantId, 'second') });
    const listed = await store.sessionsOf(ground, ann, NOW);
    expect(listed.map(({ id, role }) => [id, role])).toEqual([[first.id, 'owner'], [second.id, 'viewer']]);
    expect(listed[0]).toMatchObject({ title: 'First', worldArea: at(0), preview: { objectCount: 3 }, needsYou: 0, running: false });
    expect(listed[0]!.createdAt).toBeInstanceOf(Date);
  });

  it('regression: with more sessions than one World lists, the newest are kept, still oldest first', async () => {
    for (let day = 0; day <= WORLD_SESSIONS_MAX; day += 1) await session(String(day), { day });
    const listed = await store.sessionsOf(ground, ann, NOW);
    expect(listed.map(({ title }) => title)).toEqual(Array.from({ length: WORLD_SESSIONS_MAX }, (_, i) => String(i + 1)));
  });

  it('ground under sessions the person is not in, as rectangles only', async () => {
    await session('Salaries', { members: { [bob]: 'owner' }, area: at(40) });
    await session('Mine', { area: at(0) });
    await session('Bob\'s, taken off', { members: { [bob]: 'owner' }, area: { off: true } });
    await session('Bob\'s, never placed', { members: { [bob]: 'owner' } });
    await session('Bob\'s, archived', { members: { [bob]: 'owner' }, area: at(80), status: 'archived' });
    expect(await store.takenByOthers(ground, ann)).toEqual([{ x: OPEN.x + 40, y: OPEN.y, w: 14, h: 10 }]);
  });

  it('counts the agents\' requests that wait, by the session they are for', async () => {
    const [budget, launch] = [await session('Budget', { day: 1 }), await session('Launch', { day: 2 })];
    const request = (sessionId: string, over: Partial<typeof approvals.$inferInsert> = {}) => ({
      id: crypto.randomUUID(), tenantId: ground.tenantId, actionType: CANVAS_EDIT_ACTION, description: 'asks',
      // The change itself names the other session: it is not that session's request.
      metadata: JSON.stringify({ sessionId, agentRef: 'seat:a', args: { sessionId: launch.id } }), ...over,
    });
    await db.insert(approvals).values([
      request(budget.id), request(budget.id, { expiresAt: new Date(NOW.getTime() + 1_000) }),
      request(budget.id, { expiresAt: new Date(NOW.getTime() - 1_000) }),
      request(budget.id, { status: 'approved' }),
      request(budget.id, { actionType: 'deploy' }),
    ]);
    expect((await store.sessionsOf(ground, ann, NOW)).map(({ id, needsYou }) => [id, needsYou])).toEqual([[budget.id, 2], [launch.id, 0]]);
  });

  it('a session is running while an agent in it reports', async () => {
    const [live, silent, done] = [await session('Live', { day: 1 }), await session('Silent', { day: 2 }), await session('Done', { day: 3 })];
    const run = (objectId: string, status: string, updatedAt: Date) => ({ tenantId: ground.tenantId, objectId, kind: 'session_agent', status, updatedAt, input: { agentRef: 'seat:a' } });
    await db.insert(runs).values([
      run(live.objectId, 'running', NOW),
      run(silent.objectId, 'running', new Date(NOW.getTime() - RUN_SILENT_AFTER_MS - 1)),
      run(done.objectId, 'succeeded', NOW),
    ]);
    expect((await store.sessionsOf(ground, ann, NOW)).map(({ running }) => running)).toEqual([true, false, false]);
  });
});
