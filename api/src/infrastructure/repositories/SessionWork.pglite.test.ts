/** Merging, deleting and bringing back a session, on real Postgres (PGlite, the whole schema). */
import { asc, eq } from 'drizzle-orm';
import { beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  DESIGN_LAYOUT, ISLAND, areasOverlap, fixedSites, isPlacedArea, refusalOn, sitesAsLaid, worldThingId, type FixedSite, type PlacedSessionArea, type SessionArea,
} from '@builderforce/creation-canvas-contract';
import { agentRefsFrom } from '../../application/canvas/agents/seatedAgents';
import { shownEventColumns } from '../../application/creation/creationEventWriter';
import { mergedSessionOf } from '../../application/creation/mergedSession';
import { SESSION_MEMBER_KIND, SESSION_OBJECT_KIND } from '../../application/creation/sessionMembers';
import type { Asker, MergeCommand } from '../../application/creation/sessionWorkPorts';
import { openWorldGround } from '../../test/openWorldGround';
import { fullSchemaDatabase } from '../../test/pgliteSchema';
import type { Db } from '../database/connection';
import {
  agentAssignments, annotations, creationSessionConnections, creationSessionEvents, creationSessionObjects, creationSessionProjectLinks, creationSessionTimeline, creationSessions, memberships, objects, projects,
  runs, segments, tenants, users,
} from '../database/schema';
import { createSessionMergeStore } from './SessionMergeRepository';
import { createSessionRemovalStore } from './SessionRemovalRepository';
import { createWorldLayoutStore } from './WorldLayoutRepository';

vi.setConfig({ hookTimeout: 300_000, testTimeout: 60_000 });

const NOW = new Date('2027-01-01T12:00:00.000Z');
/** A strip of open ground; `area` counts from its west end. */
const OPEN = openWorldGround(60, 10);
const area = (x: number): PlacedSessionArea => ({ x: OPEN.x + x, y: OPEN.y, w: 14, h: 10, hue: 200 });
const minute = (n: number) => new Date(Date.UTC(2026, 11, 1, 0, n));
/** On open ground, at its own size and colour, and over none of these. */
function expectOpen(place: unknown, others: readonly PlacedSessionArea[], sites = fixedSites()) {
  const stands = place as SessionArea | null;
  if (!isPlacedArea(stands)) throw new Error('it stands nowhere');
  expect(stands).toMatchObject({ w: 14, h: 10, hue: 200 });
  expect(refusalOn(ISLAND.facts, stands, sites)).toBeNull();
  for (const other of others) expect(areasOverlap(stands, other)).toBe(false);
}

let db: Db;
let ann: Asker;
let tenantId: number;
let segmentId: string;
let n = 0;

beforeAll(async () => { db = (await fullSchemaDatabase()).db; });
beforeEach(async () => {
  n += 1;
  ann = { tenantId: 0, userId: `ann-work-${n}` };
  await db.insert(users).values([ann.userId, `bob-work-${n}`].map((id) => ({ id, email: `${id}@example.test` })));
  tenantId = (await db.insert(tenants).values({ name: 'w', slug: `session-work-${n}` }).returning({ id: tenants.id }))[0]!.id;
  ann.tenantId = tenantId;
  segmentId = (await db.insert(segments).values({ tenantId, displayName: 'main', slug: 'main' }).returning({ id: segments.id }))[0]!.id;
});

interface Seed { role?: string; place?: SessionArea; said?: [minute: number, body: string][]; cards?: string[]; agents?: Record<string, unknown> }
async function session(title: string, { role = 'owner', place, said = [], cards = [], agents = {} }: Seed = {}) {
  const id = crypto.randomUUID();
  await db.insert(creationSessions).values({ id, title, tenantId, segmentId, ...(place && { worldArea: place }) });
  const [board] = await db.insert(objects).values({ tenantId, kind: SESSION_OBJECT_KIND, refId: id, domain: 'canvas' }).returning({ id: objects.id });
  await db.insert(memberships).values({ tenantId, objectId: board!.id, memberKind: SESSION_MEMBER_KIND, memberRef: ann.userId, role, state: 'active' });
  const made = cards.map((card, at) => ({ id: crypto.randomUUID(), sessionId: id, kind: 'note', canvasData: { x: at * 300, y: 0 }, content: { title: card } }));
  if (made.length > 0) await db.insert(creationSessionObjects).values(made);
  if (made.length > 1) await db.insert(creationSessionConnections).values({ sessionId: id, sourceObjectId: made[0]!.id, targetObjectId: made[1]!.id });
  if (said.length > 0) {
    await db.insert(creationSessionTimeline).values(said.map(([at, body]) => ({ sessionId: id, clientMessageId: `m-${at}`, messageRole: 'user', body, createdAt: minute(at) })));
  }
  const rows = Object.entries(agents).map(([agentRef, access]) => ({ tenantId, agentKind: 'registered', agentRef, scope: 'canvas', scopeId: id, access, taskTemplate: `${title}: ${agentRef}` }));
  if (rows.length > 0) await db.insert(agentAssignments).values(rows);
  return { id, boardId: board!.id, cards: made.map((card) => card.id) };
}

/** A session as ann reads it. */
const read = (id: string) => ({ id, tenantId, segmentId, userId: ann.userId });
const row = async (id: string) => (await db.select().from(creationSessions).where(eq(creationSessions.id, id)))[0]!;
const conversation = async (id: string) => (await db.select().from(creationSessionTimeline).where(eq(creationSessionTimeline.sessionId, id)).orderBy(asc(creationSessionTimeline.id))).map(({ body }) => body);
const cardsOf = async (id: string) => db.select().from(creationSessionObjects).where(eq(creationSessionObjects.sessionId, id));
const linksOf = async (id: string) => db.select().from(creationSessionConnections).where(eq(creationSessionConnections.sessionId, id));
const agentsOf = async (id: string) => (await db.select().from(agentAssignments).where(eq(agentAssignments.scopeId, id))).sort((a, b) => a.agentRef.localeCompare(b.agentRef));
/** A comment on a board, as said by ann. Answers its id. */
const comment = async (boardId: string, body: string, anchor: unknown, parentId: number | null = null) =>
  (await db.insert(annotations).values({ tenantId, objectId: boardId, kind: 'comment', authorRef: ann.userId, body, anchor, parentId }).returning({ id: annotations.id }))[0]!.id;
const commentsOf = async (boardId: string) =>
  (await db.select().from(annotations).where(eq(annotations.objectId, boardId)).orderBy(asc(annotations.id))).map(({ body, anchor }) => [body, anchor]);
const access = (level: string) => ({ objects: {}, default: level, askFirst: [], acceptance: [] });
const works = (boardId: string) => db.insert(runs).values({ tenantId, objectId: boardId, kind: 'session_agent', status: 'running', updatedAt: NOW, input: { agentRef: 'a' } });

const merge = (targetSessionId: string, sourceSessionId: string, over: Partial<MergeCommand> = {}) => createSessionMergeStore(db).merge(ann, {
  targetSessionId, sourceSessionId, shift: { x: 1_000, y: 0 }, mergeId: crypto.randomUUID(), refs: agentRefsFrom(tenantId, []), now: NOW, ...over,
});
/** Make Town, moved onto `area(x)`. Answers what always stands on the ground then. */
async function moveTown(x: number): Promise<readonly FixedSite[]> {
  const { w, h } = fixedSites().find(({ id }) => id === 'make')!.rect;
  const things = { [worldThingId('town', 'make')]: { x: area(x).x + 7, z: OPEN.y + 5, w, d: h } };
  await createWorldLayoutStore(db).change({ tenantId, segmentId }, ann.userId, () => ({ keep: { ...DESIGN_LAYOUT, things }, answer: null }));
  return sitesAsLaid(fixedSites(), { things });
}

describe('merging two sessions', () => {
  it('regression: objects with their links, both conversations in time order, and one row per agent', async () => {
    const budget = await session('Budget', { cards: ['A'], said: [[1, 'one'], [3, 'three']], agents: { x: access('edit') }, place: area(0) });
    const launch = await session('Launch', { cards: ['B', 'C'], said: [[2, 'two'], [4, 'four']], agents: { x: access('read'), y: access('read') }, place: area(20) });
    const result = await merge(budget.id, launch.id, { keepNameOf: launch.id, area: { ...area(0), w: 34 } });
    expect(result).toMatchObject({ kind: 'merged', session: { id: budget.id, title: 'Launch', revision: 1 } });
    expect(await conversation(budget.id)).toEqual(['one', 'two', 'three', 'four']);
    const cards = await cardsOf(budget.id);
    expect(cards.map(({ content }) => (content as { title: string }).title).sort()).toEqual(['A', 'B', 'C']);
    const [link] = await linksOf(budget.id);
    const nameOf = (id: string) => (cards.find((card) => card.id === id)!.content as { title: string }).title;
    expect([nameOf(link!.sourceObjectId), nameOf(link!.targetObjectId)]).toEqual(['B', 'C']);
    expect((await agentsOf(budget.id)).map(({ agentRef, taskTemplate }) => [agentRef, taskTemplate])).toEqual([['x', 'Budget: x'], ['y', 'Launch: y']]);
    expect(await row(budget.id)).toMatchObject({ title: 'Launch', worldArea: { ...area(0), w: 34 }, canvasRevision: 1 });
    expect((await row(launch.id)).status).toBe('archived');
  });

  it('regression: what was said before the other conversation began keeps its row id, also in a second merge', async () => {
    const idsOf = async (id: string) => new Map((await db.select().from(creationSessionTimeline).where(eq(creationSessionTimeline.sessionId, id))).map((said) => [said.body, said.id]));
    const budget = await session('Budget', { said: [[1, 'one'], [2, 'two'], [5, 'five']] });
    const [launch, third, last] = [
      await session('Launch', { said: [[3, 'three'], [6, 'six']] }), await session('Third', { said: [[4, 'four']] }), await session('Last', { said: [[7, 'seven']] }),
    ];
    const before = await idsOf(budget.id);
    await merge(budget.id, launch.id);
    const between = await idsOf(budget.id);
    for (const body of ['one', 'two']) expect(between.get(body)).toBe(before.get(body));
    await merge(budget.id, third.id);
    const after = await idsOf(budget.id);
    for (const body of ['one', 'two', 'three']) expect(after.get(body)).toBe(between.get(body));
    await merge(budget.id, last.id);
    expect(await conversation(budget.id)).toEqual(['one', 'two', 'three', 'four', 'five', 'six', 'seven']);
    // All of it was said before the last one, so none of it is written again.
    for (const [body, id] of after) expect((await idsOf(budget.id)).get(body)).toBe(id);
  });

  it('regression: members read the event of a merge without what taking it back needs', async () => {
    const [budget, launch] = [await session('Budget'), await session('Launch', { cards: ['B'] })];
    await merge(budget.id, launch.id);
    const shown = await db.select(shownEventColumns()).from(creationSessionEvents).where(eq(creationSessionEvents.sessionId, budget.id));
    expect(shown).toMatchObject([{ sessionId: budget.id, eventType: 'session.merged', revision: 1 }]);
    expect(shown[0]!.payload).toEqual({ sourceSessionId: launch.id, importedObjects: 1 });
  });

  it('regression: an undo leaves both sessions as they were, and keeps what was said since', async () => {
    const budget = await session('Budget', { cards: ['A'], said: [[1, 'one'], [3, 'three']], agents: { x: access('edit') }, place: area(0) });
    const launch = await session('Launch', { cards: ['B', 'C'], said: [[2, 'two']], agents: { x: access('read'), y: access('read') }, place: area(20) });
    const mergeId = crypto.randomUUID();
    await merge(budget.id, launch.id, { mergeId, keepNameOf: launch.id, area: { ...area(0), w: 34 } });
    await db.insert(creationSessionTimeline).values({ sessionId: budget.id, clientMessageId: 'after', messageRole: 'user', body: 'after', createdAt: minute(9) });
    const undone = await createSessionMergeStore(db).unmerge(ann, { targetSessionId: budget.id, mergeId, now: NOW });
    expect(undone).toMatchObject({ kind: 'unmerged', sourceSessionId: launch.id, session: { title: 'Budget', revision: 2 } });
    expect(await conversation(budget.id)).toEqual(['one', 'three', 'after']);
    expect((await cardsOf(budget.id)).map(({ id }) => id)).toEqual(budget.cards);
    expect(await linksOf(budget.id)).toEqual([]);
    expect((await agentsOf(budget.id)).map(({ agentRef, access: stored }) => [agentRef, stored])).toEqual([['x', access('edit')]]);
    expect(await row(budget.id)).toMatchObject({ title: 'Budget', worldArea: area(0) });
    expect(await row(launch.id)).toMatchObject({ status: 'active', archivedAt: null, worldArea: area(20) });
    expect(await cardsOf(launch.id)).toHaveLength(2);
  });

  it('regression: a session placed on the freed ground keeps it, and the one that comes back goes to the nearest free ground', async () => {
    const [budget, launch] = [await session('Budget', { place: area(0) }), await session('Launch', { place: area(20) })];
    const mergeId = crypto.randomUUID();
    await merge(budget.id, launch.id, { mergeId });
    const third = await session('Third', { place: area(25) });
    const undone = await createSessionMergeStore(db).unmerge(ann, { targetSessionId: budget.id, mergeId, now: NOW });
    const { worldArea } = await row(launch.id);
    expectOpen(worldArea, [area(0), area(25)]);
    expect(undone).toMatchObject({ kind: 'unmerged', worldArea: area(0), sourceArea: worldArea });
    expect((await row(third.id)).worldArea).toEqual(area(25));
    expect((await row(budget.id)).worldArea).toEqual(area(0));
  });

  it('regression: where both lost their ground they come back beside each other, never on each other', async () => {
    const [budget, launch] = [await session('Budget', { place: area(0) }), await session('Launch', { place: area(20) })];
    const mergeId = crypto.randomUUID();
    await merge(budget.id, launch.id, { mergeId, area: area(46) });
    const wide = { ...area(0), w: 34 };
    await session('Third', { place: wide });
    await createSessionMergeStore(db).unmerge(ann, { targetSessionId: budget.id, mergeId, now: NOW });
    const first = (await row(budget.id)).worldArea as PlacedSessionArea;
    expectOpen(first, [wide]);
    expectOpen((await row(launch.id)).worldArea, [wide, first]);
  });

  it('regression: a merge onto ground that is always taken, or that a town was moved to, is refused and changes nothing', async () => {
    const [budget, launch] = [await session('Budget', { place: area(0) }), await session('Launch', { place: area(20) })];
    const refused = { kind: 'refused', refusal: 'session_area_ground' };
    const { rect } = fixedSites().find(({ id }) => id === 'hq')!;
    expect(await merge(budget.id, launch.id, { area: { ...area(0), x: rect.x, y: rect.y } })).toMatchObject({ ...refused, ground: { reason: 'site' } });
    await moveTown(44);
    expect(await merge(budget.id, launch.id, { area: area(44) })).toEqual({ ...refused, ground: { reason: 'site', id: 'make', site: 'town' } });
    const { bounds } = ISLAND.facts;
    expect(await merge(budget.id, launch.id, { area: { ...area(0), x: bounds.x - 100 } })).toMatchObject({ ...refused, ground: { reason: expect.stringMatching(/water|edge/) } });
    expect((await row(launch.id)).status).toBe('active');
    expect((await row(budget.id)).worldArea).toEqual(area(0));
  });

  it('regression: the merged board can only be taken apart while nothing else was changed on it', async () => {
    const [budget, launch] = [await session('Budget'), await session('Launch', { cards: ['B'] })];
    const mergeId = crypto.randomUUID();
    await merge(budget.id, launch.id, { mergeId });
    await db.update(creationSessions).set({ canvasRevision: 2 }).where(eq(creationSessions.id, budget.id));
    expect(await createSessionMergeStore(db).unmerge(ann, { targetSessionId: budget.id, mergeId, now: NOW })).toMatchObject({ kind: 'refused', refusal: 'session_changed' });
    expect(await cardsOf(budget.id)).toHaveLength(1);
  });

  it('regression: a project both are linked to keeps the link it had, and an undo takes only the links the merge added', async () => {
    const [budget, launch] = [await session('Budget'), await session('Launch')];
    const made = await db.insert(projects).values(['app', 'other'].map((name) => ({ tenantId, segmentId, name, key: `${name}-work-${n}` }))).returning({ id: projects.id });
    const [app, other] = made.map(({ id }) => id) as [number, number];
    await db.insert(creationSessionProjectLinks).values([
      { sessionId: budget.id, projectId: app, linkKind: 'app' }, { sessionId: launch.id, projectId: app }, { sessionId: launch.id, projectId: other },
    ]);
    const links = async () => (await db.select().from(creationSessionProjectLinks).where(eq(creationSessionProjectLinks.sessionId, budget.id)))
      .map(({ projectId, linkKind }) => [projectId, linkKind]).sort((a, b) => Number(a[0]) - Number(b[0]));
    const mergeId = crypto.randomUUID();
    expect(await merge(budget.id, launch.id, { mergeId })).toMatchObject({ kind: 'merged' });
    expect(await links()).toEqual([[app, 'app'], [other, 'reference']]);
    expect(await createSessionMergeStore(db).unmerge(ann, { targetSessionId: budget.id, mergeId, now: NOW })).toMatchObject({ kind: 'unmerged' });
    expect(await links()).toEqual([[app, 'app']]);
  });

  it('regression: not taken apart while somebody else edits one of the objects that would go', async () => {
    const [budget, launch] = [await session('Budget', { cards: ['A'] }), await session('Launch', { cards: ['B'] })];
    const mergeId = crypto.randomUUID();
    await merge(budget.id, launch.id, { mergeId });
    const came = (await cardsOf(budget.id)).find(({ id }) => id !== budget.cards[0])!.id;
    const hold = (id: string, lockedBy: string) => db.update(creationSessionObjects).set({ lockedBy, lockExpiresAt: new Date(NOW.getTime() + 60_000) }).where(eq(creationSessionObjects.id, id));
    const undo = () => createSessionMergeStore(db).unmerge(ann, { targetSessionId: budget.id, mergeId, now: NOW });
    await hold(budget.cards[0]!, `bob-work-${n}`);
    await hold(came, `bob-work-${n}`);
    expect(await undo()).toEqual({ kind: 'refused', refusal: 'session_object_held', sessionId: budget.id });
    expect(await cardsOf(budget.id)).toHaveLength(2);
    // What ann holds, and what stays, stops nothing.
    await hold(came, ann.userId);
    expect(await undo()).toMatchObject({ kind: 'unmerged' });
  });

  it('regression: comments go with the objects they are on, and back with them', async () => {
    const [budget, launch] = [await session('Budget', { cards: ['A'] }), await session('Launch', { cards: ['B', 'C'] })];
    const on = (card: string) => ({ canvasObjectId: card });
    const onB = await comment(launch.boardId, 'on B', { ...on(launch.cards[0]!), x: 3 });
    await comment(launch.boardId, 'a reply', null, onB);
    await comment(launch.boardId, 'on the board', null);
    await comment(budget.boardId, 'on A', on(budget.cards[0]!));
    const mergeId = crypto.randomUUID();
    await merge(budget.id, launch.id, { mergeId });
    const b = (await cardsOf(budget.id)).find(({ content }) => (content as { title: string }).title === 'B')!.id;
    expect(await commentsOf(budget.boardId)).toEqual([['on B', { ...on(b), x: 3 }], ['a reply', null], ['on A', on(budget.cards[0]!)]]);
    expect(await commentsOf(launch.boardId)).toEqual([['on the board', null]]);
    await comment(budget.boardId, 'said since', on(b));
    await createSessionMergeStore(db).unmerge(ann, { targetSessionId: budget.id, mergeId, now: NOW });
    expect(await commentsOf(budget.boardId)).toEqual([['on A', on(budget.cards[0]!)]]);
    expect(await commentsOf(launch.boardId)).toEqual([
      ['on B', { ...on(launch.cards[0]!), x: 3 }], ['a reply', null], ['on the board', null], ['said since', on(launch.cards[0]!)],
    ]);
  });

  it('regression: several merges into one are taken back one by one, and not past another change', async () => {
    const [budget, launch, third] = [await session('Budget'), await session('Launch', { cards: ['B'] }), await session('Third', { cards: ['C'] })];
    const [first, second] = [crypto.randomUUID(), crypto.randomUUID()];
    await merge(budget.id, launch.id, { mergeId: first });
    await merge(budget.id, third.id, { mergeId: second });
    const undo = (mergeId: string) => createSessionMergeStore(db).unmerge(ann, { targetSessionId: budget.id, mergeId, now: NOW });
    expect(await undo(first)).toMatchObject({ kind: 'refused', refusal: 'session_changed' });
    expect(await undo(second)).toMatchObject({ kind: 'unmerged', sourceSessionId: third.id });
    expect(await undo(first)).toMatchObject({ kind: 'unmerged', sourceSessionId: launch.id });
    expect(await cardsOf(budget.id)).toEqual([]);
  });

  it('regression: one that was itself merged away for a while can still be taken apart', async () => {
    const [budget, launch, third] = [await session('Budget'), await session('Launch', { cards: ['B'] }), await session('Third')];
    const [first, second] = [crypto.randomUUID(), crypto.randomUUID()];
    await merge(budget.id, launch.id, { mergeId: first });
    await merge(third.id, budget.id, { mergeId: second });
    await createSessionMergeStore(db).unmerge(ann, { targetSessionId: third.id, mergeId: second, now: NOW });
    expect(await createSessionMergeStore(db).unmerge(ann, { targetSessionId: budget.id, mergeId: first, now: NOW })).toMatchObject({ kind: 'unmerged' });
  });

  it('regression: an old link leads to the session it was merged into in the end, and after an undo to itself', async () => {
    const [budget, launch, third] = [await session('Budget'), await session('Launch'), await session('Third')];
    const went = (id: string, asker = ann) => mergedSessionOf(db, {} as never, asker, { id, tenantId });
    const mergeId = crypto.randomUUID();
    await merge(budget.id, launch.id);
    await merge(third.id, budget.id, { mergeId });
    expect(await went(launch.id)).toEqual({ id: third.id });
    expect(await went(third.id)).toBeNull();
    // Somebody who is not in the merged session.
    expect(await went(launch.id, { tenantId, userId: `bob-work-${n}` })).toEqual({ id: null });
    await createSessionMergeStore(db).unmerge(ann, { targetSessionId: third.id, mergeId, now: NOW });
    expect(await went(budget.id)).toBeNull();
    expect(await went(launch.id)).toEqual({ id: budget.id });
  });

  it('regression: one that was taken out of the archive by hand is itself again, also when it is archived later', async () => {
    const [budget, launch] = [await session('Budget'), await session('Launch')];
    const removals = createSessionRemovalStore(db), went = () => mergedSessionOf(db, {} as never, ann, { id: launch.id, tenantId });
    await merge(budget.id, launch.id);
    expect(await removals.setArchived(ann, launch.id, false, NOW)).toMatchObject({ kind: 'unarchived' });
    expect(await went()).toBeNull();
    expect(await removals.setArchived(ann, launch.id, true, minute(55))).toMatchObject({ kind: 'archived' });
    expect(await went()).toBeNull();
  });

  it.each(['target', 'source'] as const)('regression: both must be the person\'s to edit (viewer of the %s)', async (which) => {
    const budget = await session('Budget', which === 'target' ? { role: 'viewer' } : {});
    const launch = await session('Launch', { cards: ['B'], ...(which === 'source' && { role: 'viewer' }) });
    expect(await merge(budget.id, launch.id)).toEqual({ kind: 'missing' });
    expect(await cardsOf(budget.id)).toEqual([]);
    expect((await row(launch.id)).status).toBe('active');
  });

  it.each(['target', 'source'] as const)('regression: not while an agent works in the %s', async (which) => {
    const both = { target: await session('Budget'), source: await session('Launch') };
    await works(both[which].boardId);
    expect(await merge(both.target.id, both.source.id)).toEqual({ kind: 'refused', refusal: 'session_running', sessionId: both[which].id });
  });

  it('regression: not when either has changed since it was read', async () => {
    const [budget, launch] = [await session('Budget'), await session('Launch')];
    const contentsOf = async (id: string) => (await createSessionRemovalStore(db).contents(read(id), NOW))!.stamp;
    const stamps = { target: await contentsOf(budget.id), source: await contentsOf(launch.id) };
    await db.update(creationSessions).set({ updatedAt: minute(50) }).where(eq(creationSessions.id, launch.id));
    expect(await merge(budget.id, launch.id, { stamps })).toEqual({ kind: 'refused', refusal: 'session_changed', sessionId: launch.id });
    expect(await merge(budget.id, launch.id, { stamps: { ...stamps, source: await contentsOf(launch.id) } })).toMatchObject({ kind: 'merged' });
  });

  it('regression: the new outline may lie on the ground of the two, and on nobody else\'s', async () => {
    const [budget, launch, third] = [await session('Budget', { place: area(0) }), await session('Launch', { place: area(20) }), await session('Third', { place: area(40) })];
    expect(await merge(budget.id, launch.id, { area: { ...area(0), w: 50 } })).toEqual({ kind: 'refused', refusal: 'session_area_overlap', blocking: { id: third.id, title: 'Third' } });
    expect((await row(launch.id)).status).toBe('active');
  });
});

describe('deleting a session', () => {
  const removals = () => createSessionRemovalStore(db);

  it('tells what goes with it', async () => {
    const { id, cards } = await session('Budget', { cards: ['A', 'B'], said: [[1, 'one']], agents: { x: access('read') } });
    expect(await removals().contents(read(id), NOW)).toMatchObject({
      id, title: 'Budget', messages: 1, links: 1, running: false, agents: [{ ref: 'x', name: null }],
      objects: expect.arrayContaining([{ id: cards[0], title: 'A', kind: 'note' }, { id: cards[1], title: 'B', kind: 'note' }]),
    });
    expect(await removals().contents({ ...read(id), tenantId: tenantId + 1 }, NOW)).toBeNull();
  });

  it('regression: an object that stands for something the reader may not open is listed without its title', async () => {
    const { id } = await session('Budget', { cards: ['A'] });
    await db.insert(creationSessionObjects).values({ sessionId: id, kind: 'project', resourceType: 'project', resourceId: '999999999', canvasData: {}, content: { title: 'Elsewhere' } });
    const { objects: listed } = (await removals().contents(read(id), NOW))!;
    expect(listed.map(({ kind, title }) => [kind, title]).sort()).toEqual([['note', 'A'], ['project', 'Access required']]);
  });

  it('regression: tells who is in it, by name, and of several only what the person may change', async () => {
    const [budget, shared] = [await session('Budget'), await session('Shared', { role: 'viewer' })];
    const bob = `bob-work-${n}`;
    await db.update(users).set({ displayName: 'Bob' }).where(eq(users.id, bob));
    await db.insert(memberships).values({ tenantId, objectId: budget.boardId, memberKind: SESSION_MEMBER_KIND, memberRef: bob, role: 'viewer', state: 'active' });
    const people = expect.arrayContaining([{ id: bob, name: 'Bob' }, expect.objectContaining({ id: ann.userId })]);
    expect((await removals().contents(read(budget.id), NOW))!.people).toEqual(people);
    const found = await removals().peopleOf(tenantId, [budget.id, shared.id], ann.userId);
    expect([...found]).toEqual([[budget.id, people]]);
  });

  it('regression: archiving is for an editor, frees its ground, and is done once', async () => {
    const [budget, shared] = [await session('Budget', { place: area(0) }), await session('Shared', { role: 'viewer' })];
    expect(await removals().setArchived(ann, budget.id, true, NOW)).toMatchObject({ kind: 'archived' });
    expect(await removals().setArchived(ann, budget.id, true, NOW)).toMatchObject({ kind: 'already' });
    expect(await removals().setArchived(ann, budget.id, false, NOW)).toMatchObject({ kind: 'unarchived' });
    expect(await row(budget.id)).toMatchObject({ status: 'active', archivedAt: null, worldArea: area(0) });
    expect(await removals().setArchived(ann, shared.id, true, NOW)).toEqual({ kind: 'missing' });
  });

  it('regression: one that comes out of the archive stands where it stood', async () => {
    const { id } = await session('Budget', { place: area(0) });
    await removals().setArchived(ann, id, true, NOW);
    await session('Beside', { place: area(14) });
    await removals().setArchived(ann, id, false, NOW);
    expect((await row(id)).worldArea).toEqual(area(0));
  });

  it('regression: where another session stands on its ground by now, it goes to the nearest free ground', async () => {
    const { id } = await session('Budget', { place: area(0) });
    await removals().setArchived(ann, id, true, NOW);
    const taken = await session('Taken', { place: area(5) });
    await removals().setArchived(ann, id, false, NOW);
    expectOpen((await row(id)).worldArea, [area(5)]);
    expect((await row(taken.id)).worldArea).toEqual(area(5));
  });

  it('regression: a deleted one comes back only when the plan has room for it', async () => {
    const { id } = await session('Budget');
    const quota = { used: 1, limit: 1, allowed: false, currentPlan: 'free' as never };
    const quotaOf = vi.fn(async (_handle: Db, _workspace: number) => quota);
    expect(await removals().restore(ann, id, NOW, quotaOf)).toEqual({ kind: 'missing' });
    expect(quotaOf).not.toHaveBeenCalled();
    await removals().remove(ann, id, NOW);
    expect(await removals().restore(ann, id, NOW, quotaOf)).toEqual({ kind: 'quota', quota });
    // Counted by the transaction that brings it back, for the session's workspace.
    expect(quotaOf.mock.calls.map(([handle, workspace]) => [handle === db, workspace])).toEqual([[false, tenantId]]);
    expect((await row(id)).status).toBe('deleted');
    expect(await removals().restore(ann, id, NOW, async () => ({ ...quota, allowed: true }))).toMatchObject({ kind: 'restored' });
  });

  it('regression: one from the archive comes back as it was there, and the link of a merged one still leads to the merged session', async () => {
    const [budget, launch] = [await session('Budget'), await session('Launch')];
    await merge(budget.id, launch.id);
    const { archivedAt } = await row(launch.id);
    expect(await removals().remove(ann, launch.id, minute(50))).toMatchObject({ kind: 'deleted' });
    expect(await removals().restore(ann, launch.id, minute(55))).toMatchObject({ kind: 'restored' });
    expect(await row(launch.id)).toMatchObject({ status: 'archived', archivedAt });
    expect(await mergedSessionOf(db, {} as never, ann, { id: launch.id, tenantId })).toEqual({ id: budget.id });
  });

  it('regression: not while an agent works in it, and only by its owner', async () => {
    const busy = await session('Busy');
    await works(busy.boardId);
    expect(await removals().remove(ann, busy.id, NOW)).toMatchObject({ kind: 'refused', refusal: 'session_running' });
    const shared = await session('Shared', { role: 'editor' });
    expect(await removals().remove(ann, shared.id, NOW)).toEqual({ kind: 'missing' });
    expect((await row(busy.id)).status).toBe('active');
  });

  it('regression: brought back with its agents, and with its place when that is still free', async () => {
    const [budget, launch] = [await session('Budget', { place: area(0), agents: { x: access('edit') } }), await session('Launch', { place: area(20) })];
    for (const { id } of [budget, launch]) {
      expect(await removals().remove(ann, id, NOW)).toMatchObject({ kind: 'deleted' });
      await db.delete(agentAssignments).where(eq(agentAssignments.scopeId, id));
    }
    await session('Third', { place: area(25) });
    expect(await removals().restore(ann, budget.id, NOW)).toMatchObject({ kind: 'restored', worldArea: area(0) });
    // Somebody stands where it stood: it goes to the nearest free ground, and the answer says where.
    const back = await removals().restore(ann, launch.id, NOW), { worldArea } = await row(launch.id);
    expectOpen(worldArea, [area(0), area(25)]);
    expect(back).toMatchObject({ kind: 'restored', worldArea });
    expect(await row(budget.id)).toMatchObject({ status: 'active', archivedAt: null });
    expect((await agentsOf(budget.id)).map(({ agentRef, access: stored, taskTemplate }) => [agentRef, stored, taskTemplate])).toEqual([['x', access('edit'), 'Budget: x']]);
    expect(await removals().restore(ann, budget.id, NOW)).toEqual({ kind: 'missing' });
  });

  it('regression: one whose ground a town was moved to comes back beside it', async () => {
    const { id } = await session('Budget', { place: area(0) });
    await removals().remove(ann, id, NOW);
    const sites = await moveTown(0);
    const back = await removals().restore(ann, id, NOW), { worldArea } = await row(id);
    expectOpen(worldArea, [], sites);
    expect(worldArea).not.toEqual(area(0));
    expect(back).toMatchObject({ kind: 'restored', worldArea });
  });
});
