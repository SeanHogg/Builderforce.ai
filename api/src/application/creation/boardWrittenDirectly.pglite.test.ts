/**
 * Every server writer of a board, on real Postgres (PGlite): once it has written, the board's preview and newest snapshot hold what
 * it wrote, and the workspace's World list is read again.
 */
import { eq } from 'drizzle-orm';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import * as schema from '../../infrastructure/database/schema';
import type { LtiLaunchContext } from '../../domain/lti/ltiClaims';
import type { Env } from '../../env';
import { canvasSyncDatabase, TENANT, uuid, type CanvasSyncDatabase } from './sync/__fixtures__/canvasSyncPglite';

const mocks = vi.hoisted(() => ({ listChanged: vi.fn(async () => undefined), reported: vi.fn(), shareToken: vi.fn() }));
vi.mock('./worldSessionsVersion', async (importOriginal) => ({
  ...(await importOriginal<typeof import('./worldSessionsVersion')>()), worldSessionsChanged: mocks.listChanged,
}));
vi.mock('../observability/caughtErrorReporter', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../observability/caughtErrorReporter')>()), reportCaughtError: mocks.reported,
}));
vi.mock('../storage/tenantStorageCap', () => ({ assertTenantStorageAvailable: async () => undefined }));
vi.mock('../tenant/tenantPlanSnapshot', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../tenant/tenantPlanSnapshot')>()), resolveTenantPlanLimits: async () => ({ maxCreationSessionHistory: -1 }),
}));
vi.mock('../activity/activityLog', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../activity/activityLog')>()), recordActivity: vi.fn(async () => undefined),
}));
vi.mock('../kernel/ObjectRegistry', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../kernel/ObjectRegistry')>()), resolveShareToken: mocks.shareToken,
}));
vi.mock('../marketing/suppression', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../marketing/suppression')>()), suppressedEmails: async () => new Set<string>(),
}));
vi.mock('../../infrastructure/auth/segmentResolver', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../../infrastructure/auth/segmentResolver')>()), resolveSegment: async () => null,
}));

import { recordActivity } from '../activity/activityLog';
import { bridgeLaunch } from '../lti/ltiLaunchBridge';
import type { LtiRegistration } from '../lti/LtiService';
import { saveImportedResume } from '../resume/profileResume';
import { declineQuote } from '../sales/prospectActions';
import { applySellMotionResult, handoffSession } from '../sales/sellMotionService';
import { runSequenceSweep } from '../sales/sequenceRunner';
import { boardRevisionBump, boardWrittenDirectly, createBoardDirectly } from './boardWrittenDirectly';
import type { GraphConnectionInput, GraphObjectInput } from './creationGraphWriter';

vi.setConfig({ hookTimeout: 300_000, testTimeout: 60_000 });

const ENV = {} as Env;
const BOARD = uuid(1);
const NOW = new Date('2027-01-02T12:00:00.000Z');
const ENROLLED = new Date(NOW.getTime() - 86_400_000).toISOString();

let base: CanvasSyncDatabase;
beforeAll(async () => {
  const { freelancerProfiles, ltiContextBindings, ltiLearnerBoards, ltiResourceBindings, mailboxConnections, oauthAccounts, tenantMembers, tenantRoleEnum } = schema;
  base = await canvasSyncDatabase({
    freelancerProfiles, ltiContextBindings, ltiLearnerBoards, ltiResourceBindings, mailboxConnections, oauthAccounts, tenantMembers, tenantRoleEnum,
  });
  // The HTTP driver's `batch`: all of it, or none.
  Object.assign(base.db, {
    batch: async (statements: Array<PromiseLike<unknown>>) => {
      await base.pg.exec('BEGIN');
      try {
        const results: unknown[] = [];
        for (const statement of statements) results.push(await statement);
        await base.pg.exec('COMMIT');
        return results;
      } catch (error) {
        await base.pg.exec('ROLLBACK');
        throw error;
      }
    },
  });
});
afterAll(() => base?.close());
beforeEach(async () => {
  await base.reset();
  for (const mock of Object.values(mocks)) mock.mockClear();
});

const note = (n: number, content: Record<string, unknown> = { title: `Note ${n}` }, kind = 'note'): GraphObjectInput =>
  ({ id: uuid(n), kind, canvasData: { x: n * 10, y: 0 }, content });

/** A board that was there before the writer came. */
async function standing(objects: GraphObjectInput[], connections: GraphConnectionInput[] = []): Promise<void> {
  await createBoardDirectly(base.db, ENV, {
    sessionId: BOARD, tenantId: TENANT, segmentId: null, title: 'Board', objects, connections, authorUserId: 'olive', eventType: 'session.created',
  });
  mocks.listChanged.mockClear();
}

interface Told { revision: number; titles: string[]; statuses: Array<string | undefined>; marks: number; snapshots: number[]; inSnapshot: number }

/** What the list, the World and the history tell of a board. */
async function told(sessionId: string): Promise<Told> {
  const [session] = await base.db.select().from(schema.creationSessions).where(eq(schema.creationSessions.id, sessionId));
  const snapshots = await base.db.select().from(schema.creationSessionSnapshots)
    .where(eq(schema.creationSessionSnapshots.sessionId, sessionId)).orderBy(schema.creationSessionSnapshots.revision);
  const preview = session!.preview as { objects: Array<{ title: string; status?: string }>; marks: unknown[] };
  return {
    revision: Number(session!.canvasRevision),
    titles: preview.objects.map(({ title }) => title).sort(),
    statuses: preview.objects.map(({ status }) => status),
    marks: preview.marks.length,
    snapshots: snapshots.map(({ revision }) => Number(revision)),
    inSnapshot: (snapshots.at(-1)!.graph as { objects: unknown[] }).objects.length,
  };
}

const addNote = async (n: number) => {
  await base.db.batch([
    base.db.insert(schema.creationSessionObjects).values({ ...note(n), sessionId: BOARD } as typeof schema.creationSessionObjects.$inferInsert),
    boardRevisionBump(base.db, { tenantId: TENANT, sessionId: BOARD }),
  ]);
};

describe('a board written directly', () => {
  it('regression: a new one tells of its objects, and the World list is asked again', async () => {
    await createBoardDirectly(base.db, ENV, {
      sessionId: BOARD, tenantId: TENANT, segmentId: null, title: 'Board', objects: [note(2)], authorUserId: 'olive', eventType: 'session.created',
    });
    expect(await told(BOARD)).toMatchObject({ revision: 1, titles: ['Note 2'], marks: 1, snapshots: [1], inSnapshot: 1 });
    expect(mocks.listChanged.mock.calls).toEqual([[ENV, TENANT]]);
  });

  it('regression: one that was there tells of what was added', async () => {
    await standing([note(2)]);
    await addNote(3);
    await boardWrittenDirectly(base.db, ENV, { tenantId: TENANT, sessionId: BOARD });
    expect(await told(BOARD)).toMatchObject({ revision: 2, titles: ['Note 2', 'Note 3'], marks: 2, snapshots: [1, 2], inSnapshot: 2 });
    expect(mocks.listChanged.mock.calls).toEqual([[ENV, TENANT]]);
  });

  it('regression: a refresh that fails is reported, and the write stays', async () => {
    await standing([note(2)]);
    await addNote(3);
    await base.pg.exec('ALTER TABLE creation_session_snapshots RENAME TO snapshots_away');
    try {
      await expect(boardWrittenDirectly(base.db, ENV, { tenantId: TENANT, sessionId: BOARD })).resolves.toBeUndefined();
    } finally {
      await base.pg.exec('ALTER TABLE snapshots_away RENAME TO creation_session_snapshots');
    }
    expect(mocks.reported).toHaveBeenCalledWith(expect.anything(), expect.objectContaining({ operation: 'writeBoardSnapshot' }));
    expect(await base.db.select().from(schema.creationSessionObjects)).toHaveLength(2);
  });
});

describe('the cadence sweep', () => {
  const cadence = (n: number, ...people: string[]) => note(n, {
    title: `Cadence ${n}`,
    sequenceState: 'running',
    steps: [{ dayOffset: 0, channel: 'call', subject: 'Hello', body: 'Ring them' }],
    enrolments: people.map((name) => ({ contactRef: `@${name}`, name, enrolledAtISO: ENROLLED, stepsSent: 0 })),
  }, 'sequence');

  it('regression: the cards it adds are told of, with ONE refresh of the board for all its cadences and cards', async () => {
    await standing([cadence(2, 'Ana', 'Ben'), cadence(3, 'Cy')]);
    const result = await runSequenceSweep(ENV, NOW, base.db);
    expect(result).toMatchObject({ sequences: 2, sent: 3, failed: 0 });
    // The board moved once per cadence; one snapshot was written, at the end.
    expect(await told(BOARD)).toMatchObject({
      revision: 3, titles: ['Cadence 2', 'Cadence 3', 'Call Ana', 'Call Ben', 'Call Cy'], snapshots: [1, 3], inSnapshot: 5,
    });
    expect(mocks.listChanged.mock.calls).toEqual([[ENV, TENANT]]);
  });

  it('regression: a sweep that wrote nothing on a board leaves it alone', async () => {
    await standing([note(2, { title: 'Paused', sequenceState: 'paused', steps: [], enrolments: [] }, 'sequence')]);
    await runSequenceSweep(ENV, NOW, base.db);
    expect(await told(BOARD)).toMatchObject({ revision: 1, snapshots: [1] });
    expect(mocks.listChanged).not.toHaveBeenCalled();
  });
});

describe('the sell motion', () => {
  it('regression: a handed-off board tells of the objects it was given, joined as they were', async () => {
    await standing([note(2), note(3)], [{ id: uuid(9), sourceObjectId: uuid(2), targetObjectId: uuid(3), kind: 'reference' }]);
    const copied = await handoffSession(base.db, ENV, { sourceSessionId: BOARD, tenantId: TENANT, title: 'Acme: go live', createdBy: 'olive' });
    if ('error' in copied) throw new Error(copied.error);
    expect(copied).toMatchObject({ objects: 2, connections: 1 });
    expect(await told(copied.sessionId)).toMatchObject({ revision: 1, titles: ['Note 2', 'Note 3'], marks: 2, snapshots: [1], inSnapshot: 2 });
    const [edge] = await base.db.select().from(schema.creationSessionConnections).where(eq(schema.creationSessionConnections.sessionId, copied.sessionId));
    const ids = (await base.db.select().from(schema.creationSessionObjects).where(eq(schema.creationSessionObjects.sessionId, copied.sessionId))).map(({ id }) => id);
    expect(ids).toEqual(expect.arrayContaining([edge!.sourceObjectId, edge!.targetObjectId]));
    expect(mocks.listChanged.mock.calls).toEqual([[ENV, TENANT]]);
  });

  it('regression: a result put on a card is in the preview and the history', async () => {
    await standing([note(2, { title: 'Call with Ana' }, 'call')]);
    await applySellMotionResult(base.db, ENV, {
      access: { session: { id: BOARD, tenantId: TENANT } } as Parameters<typeof applySellMotionResult>[2]['access'],
      card: { id: uuid(2), kind: 'call', content: { title: 'Call with Ana' } },
      userId: 'olive', patch: { status: 'Read' }, eventType: 'call.read', payload: {},
    });
    expect(await told(BOARD)).toMatchObject({ revision: 2, titles: ['Call with Ana'], statuses: ['Read'], snapshots: [1, 2] });
  });

  it('regression: a quote the buyer declines says so in the preview', async () => {
    await standing([note(2, { title: 'Quote', quoteState: 'issued' }, 'quote')]);
    mocks.shareToken.mockResolvedValue({ tenantId: TENANT, objectId: uuid(50), scope: 'view' });
    expect(await declineQuote(base.db, ENV, { token: 't', quoteObjectId: uuid(2), reason: 'Too late' })).toBe(true);
    expect(await told(BOARD)).toMatchObject({ revision: 2, statuses: ['Declined'], snapshots: [1, 2] });
  });

  it('regression: the board is refreshed last, when all that belongs to the write is recorded, and also when that fails', async () => {
    await standing([note(2, { title: 'Quote', quoteState: 'issued' }, 'quote')]);
    mocks.shareToken.mockResolvedValue({ tenantId: TENANT, objectId: uuid(50), scope: 'view' });
    let before: unknown;
    vi.mocked(recordActivity).mockImplementationOnce(async () => {
      before = { ...await told(BOARD), events: (await base.db.select().from(schema.creationSessionEvents)).length };
      throw new Error('not recorded');
    });
    await expect(declineQuote(base.db, ENV, { token: 't', quoteObjectId: uuid(2), reason: '' })).rejects.toThrow('not recorded');
    expect(before).toMatchObject({ revision: 2, snapshots: [1], events: 2 });
    expect(await told(BOARD)).toMatchObject({ statuses: ['Declined'], snapshots: [1, 2] });
  });
});

describe('the profile\'s résumé', () => {
  it('regression: the board it is put on tells of it, and of its next version', async () => {
    await base.db.insert(schema.freelancerProfiles).values({ userId: 'olive' });
    const input = { userId: 'olive', tenantId: TENANT, title: 'Olive Reed', markdown: '# Olive Reed' };
    const made = await saveImportedResume(base.db, ENV, input);
    expect(await told(made.sessionId)).toMatchObject({ revision: 2, titles: ['Olive Reed'], marks: 1, snapshots: [1, 2], inSnapshot: 1 });
    // For the new board, and for what was put on it.
    expect(mocks.listChanged.mock.calls).toEqual([[ENV, TENANT], [ENV, TENANT]]);

    const again = await saveImportedResume(base.db, ENV, { ...input, markdown: '# Olive Reed, again' });
    expect(again.objectId).toBe(made.objectId);
    expect(await told(made.sessionId)).toMatchObject({ revision: 3, snapshots: [1, 2, 3], inSnapshot: 1 });
  });

  it('regression: the profile points at it before its board is refreshed', async () => {
    await base.db.insert(schema.freelancerProfiles).values({ userId: 'olive' });
    const pointers: Array<string | null> = [];
    const look = async () => {
      const [profile] = await base.db.select({ at: schema.freelancerProfiles.resumeObjectId }).from(schema.freelancerProfiles);
      pointers.push(profile!.at);
      return undefined;
    };
    mocks.listChanged.mockImplementationOnce(look).mockImplementationOnce(look);
    const made = await saveImportedResume(base.db, ENV, { userId: 'olive', tenantId: TENANT, title: 'Olive Reed', markdown: '# Olive Reed' });
    // First the new, empty board; then the résumé on it.
    expect(pointers).toEqual([null, made.objectId]);
  });
});

describe('a launch from an LMS', () => {
  const given: Partial<LtiRegistration> = { id: 3, label: 'University LMS', issuer: 'https://lms.example.edu', deploymentIds: ['dep-1'], tenantId: TENANT };
  const registration = given as LtiRegistration;
  const launch = (over: Partial<LtiLaunchContext>) => ({
    messageType: 'LtiResourceLinkRequest', issuer: registration.issuer, clientId: 'tool', deploymentId: 'dep-1',
    subject: 'T1', name: 'Tess Teacher', email: 'tess@example.edu', roles: [], capability: 'teach',
    contextId: 'course-99', contextLabel: 'PHYS2041', contextTitle: 'Quantum Mechanics', resourceLinkId: 'link-1', resourceLinkTitle: 'Essay 1',
    targetLinkUri: '', lineItemsUrl: null, lineItemUrl: null, agsScopes: [], membershipsUrl: null, custom: {}, ...over,
  }) as LtiLaunchContext;
  const open = async (over: Partial<LtiLaunchContext> = {}): Promise<string> => {
    const result = await bridgeLaunch(base.db, registration, launch(over));
    if (!result.ok) throw new Error(result.error);
    return result.sessionId;
  };

  it('regression: the course board tells of its cohort and of each assignment, and a repeated launch adds nothing', async () => {
    const board = await open();
    expect(await told(board)).toMatchObject({ revision: 2, titles: ['Essay 1', 'Quantum Mechanics'], marks: 2, snapshots: [1, 2], inSnapshot: 2 });
    expect(mocks.listChanged).toHaveBeenCalledWith(undefined, TENANT);

    mocks.listChanged.mockClear();
    expect(await open({ resourceLinkId: 'link-2', resourceLinkTitle: 'Essay 2' })).toBe(board);
    expect(await told(board)).toMatchObject({ revision: 3, titles: ['Essay 1', 'Essay 2', 'Quantum Mechanics'], marks: 3, snapshots: [1, 2, 3], inSnapshot: 3 });
    // For the launcher who joins the board, and for the assignment that now stands on it.
    expect(mocks.listChanged).toHaveBeenCalledTimes(2);

    mocks.listChanged.mockClear();
    await open({ resourceLinkId: 'link-2', resourceLinkTitle: 'Essay 2' });
    expect(await told(board)).toMatchObject({ revision: 3, marks: 3, snapshots: [1, 2, 3] });
    expect(mocks.listChanged).toHaveBeenCalledTimes(1);
  });

  it('regression: a launch that says something new of a card moves the board once for it, and one that says the same leaves the card', async () => {
    const board = await open();
    const cards = () => base.db.select({ id: schema.creationSessionObjects.id, updatedAt: schema.creationSessionObjects.updatedAt, updatedBy: schema.creationSessionObjects.updatedBy })
      .from(schema.creationSessionObjects).orderBy(schema.creationSessionObjects.id);
    const before = await cards();
    await open();
    expect(await cards()).toEqual(before);
    expect(await told(board)).toMatchObject({ revision: 2, snapshots: [1, 2] });

    await open({ resourceLinkTitle: 'Essay 1, revised' });
    expect(await told(board)).toMatchObject({ revision: 3, titles: ['Essay 1, revised', 'Quantum Mechanics'], snapshots: [1, 2, 3] });
    await open({ resourceLinkId: '', contextTitle: 'Quantum Mechanics II' });
    expect(await told(board)).toMatchObject({ revision: 4, titles: ['Essay 1, revised', 'Quantum Mechanics II'], snapshots: [1, 2, 3, 4] });
  });

  it('regression: a repeated launch keeps the roster that was imported on the course\'s card', async () => {
    await open({ resourceLinkId: '' });
    const cohort = eq(schema.creationSessionObjects.kind, 'cohort');
    await base.db.update(schema.creationSessionObjects).set({ content: { title: 'Quantum Mechanics', status: 'ready', learners: ['Alex'] } }).where(cohort);
    await open({ resourceLinkId: '', contextTitle: 'Quantum Mechanics II' });
    const [card] = await base.db.select({ content: schema.creationSessionObjects.content }).from(schema.creationSessionObjects).where(cohort);
    expect(card!.content).toMatchObject({ title: 'Quantum Mechanics II', status: 'ready', learners: ['Alex'] });
  });

  it('regression: a learner\'s own board tells of the work it was made with', async () => {
    const course = await open();
    await base.db.insert(schema.creationSessionObjects).values({
      id: uuid(7), sessionId: course, kind: 'submission', canvasData: { x: 0, y: 0 },
      content: { title: 'Alex: Essay 1', learnerRef: 'S1', assignmentRef: 'Essay 1' },
    });
    mocks.listChanged.mockClear();
    const own = await open({ subject: 'S1', name: 'Alex Learner', email: 'alex@example.edu', capability: 'learn' });
    expect(own).not.toBe(course);
    expect(await told(own)).toMatchObject({ revision: 1, titles: ['Alex: Essay 1', 'Essay 1'], marks: 2, snapshots: [1], inSnapshot: 2 });
    expect(mocks.listChanged.mock.calls).toEqual([[undefined, TENANT]]);
  });
});
