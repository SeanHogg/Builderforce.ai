/** Session-agent runs on real Postgres (PGlite, the whole schema): the narrow reads, and what their retention removes and keeps. */
import { eq } from 'drizzle-orm';
import { beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { tenantsByHistoryWindow } from '../../application/maintenance/planHistoryRetention';
import { runSessionAgentRunRetention } from '../../application/maintenance/sessionAgentRunRetention';
import { HOST_STEP_TYPES, RUN_STEPS_READ_MAX, boundedStep, toRunView, type RunInput, type StepType } from '../../application/canvas/agents/runs/sessionAgentRunModel';
import { DAY_MS } from '../../domain/shared/time';
import { fullSchemaDatabase } from '../../test/pgliteSchema';
import type { Db } from '../database/connection';
import { creationSessions, objects, runs, tenants } from '../database/schema';
import { createSessionAgentRunStore } from './SessionAgentRunRepository';

vi.setConfig({ hookTimeout: 300_000, testTimeout: 60_000 });

const NOW = new Date('2026-12-31T12:00:00.000Z');
const ago = (ms: number) => new Date(NOW.getTime() - ms);
let db: Db;
let store: ReturnType<typeof createSessionAgentRunStore>;
let tenantId: number;
let sessionId: string;
let objectId: string;
let n = 0;

beforeAll(async () => {
  db = (await fullSchemaDatabase()).db;
  // neon-http's atomic `batch` has no PGlite twin; the statements are the same, run in order.
  Object.assign(db, { batch: async (statements: Array<PromiseLike<unknown>>) => { for (const statement of statements) await statement; } });
  store = createSessionAgentRunStore(db);
});

beforeEach(async () => {
  n += 1;
  sessionId = crypto.randomUUID();
  const [tenant] = await db.insert(tenants).values({ name: 'Runs', slug: `session-agent-runs-${n}` }).returning({ id: tenants.id });
  tenantId = tenant!.id;
  await db.insert(creationSessions).values({ id: sessionId, tenantId, title: 'Budget' });
  const [object] = await db.insert(objects).values({ tenantId, kind: 'creation_session', refId: sessionId, domain: 'canvas' }).returning({ id: objects.id });
  objectId = object!.id;
});

const input = (agentRef: string): RunInput => ({
  sessionId, agentRef, agentKind: 'builtin', agentName: 'Ada', runtimeId: 'rt', projectId: null, instructions: 'Fix the budget', model: null,
  access: { objects: {}, default: 'edit', askFirst: [], acceptance: [] }, startedBy: 'u1',
});
const step = (eventId: string, type: StepType) => ({ input: boundedStep({ eventId, type, title: eventId, detail: 'a long detail', wrote: true }), ok: true });
/** A run with a criterion, a host step, a canvas step and a message: five rows. */
async function seeded(agentRef: string, at: Date): Promise<number> {
  const run = (await store.start(tenantId, objectId, input(agentRef), [{ criterionId: 'a', text: 'Adds up' }], at))!;
  await store.addSteps(tenantId, run.id, [step('e1', 'evidence'), step('c1', 'canvas')], at);
  await store.addControl(tenantId, run.id, { message: 'Use euros', sentBy: 'u2' }, at);
  return run.id;
}
const reviewAt = (at: Date, model = 'reviewer') => ({ review: { at: at.toISOString(), model, problem: null } });
const mine = () => db.select().from(runs).where(eq(runs.tenantId, tenantId));

describe('the narrow reads', () => {
  it('regression: a list reads the criteria and only the steps they cite, without detail or instructions', async () => {
    const first = await seeded('one', NOW);
    const second = await seeded('two', NOW);
    const rows = await store.children(tenantId, first);
    const check = rows.find((row) => row.kind === 'session_agent_check')!;
    const cited = rows.find((row) => row.kind === 'session_agent_step')!;
    await store.saveReview(tenantId, first, reviewAt(NOW), [{ checkId: check.id, status: 'succeeded', output: { evidence: [cited.id] } }], NOW);

    const listed = await store.list(tenantId, objectId, 20);
    expect(listed.map(({ id }) => id)).toEqual([second, first]);
    expect(listed[0]!.input).toMatchObject({ agentRef: 'two', startedBy: 'u1' });
    expect(listed[0]!.input).not.toHaveProperty('instructions');
    expect(listed[0]!.input).not.toHaveProperty('access');

    const read = await store.checksWithEvidence(tenantId, objectId, [first, second]);
    expect(read.map(({ kind }) => kind).sort()).toEqual(['session_agent_check', 'session_agent_check', 'session_agent_step']);
    expect(read.find(({ id }) => id === cited.id)!.input).not.toHaveProperty('detail');
    expect(toRunView(listed[1]!, read, NOW, 0).checks).toMatchObject([{ verdict: 'passed', evidence: [cited.id] }]);
  });

  it('regression: a heartbeat reads the undelivered messages only, and the host\'s limit counts the host\'s steps only', async () => {
    const id = await seeded('one', NOW);
    const [waiting, ...rest] = await store.queuedControls(tenantId, id);
    expect(rest).toEqual([]);
    expect(waiting!.input.message).toBe('Use euros');
    await store.acknowledgeControls(tenantId, id, [waiting!.id], NOW);
    expect(await store.queuedControls(tenantId, id)).toEqual([]);
    expect(await store.countSteps(tenantId, id)).toBe(2);
    expect(await store.countSteps(tenantId, id, HOST_STEP_TYPES)).toBe(1);
  });
});

it('regression: withdrawing a run\'s messages ends the queued ones as cancelled, and leaves the delivered ones and other runs\' alone', async () => {
  const id = await seeded('one', NOW);
  const other = await seeded('two', NOW);
  const [delivered] = await store.queuedControls(tenantId, id);
  await store.acknowledgeControls(tenantId, id, [delivered!.id], NOW);
  await store.addControl(tenantId, id, { message: 'And round them', sentBy: 'u2' }, NOW);
  await store.withdrawControls(tenantId, id, NOW);
  const messages = (await mine()).filter((row) => row.kind === 'session_agent_control' && row.parentRunId === id);
  expect(messages.map(({ status }) => status).sort()).toEqual(['cancelled', 'succeeded']);
  expect(await store.queuedControls(tenantId, other)).toHaveLength(1);
});

describe('a run with more steps than one read returns', () => {
  it('regression: the newest are read, oldest first, with its criteria', async () => {
    const id = await seeded('one', NOW);
    const notes = (from: number, count: number) => Array.from({ length: count }, (_, i) => step(`x${from + i}`, 'note'));
    for (let from = 0; from < RUN_STEPS_READ_MAX; from += 500) await store.addSteps(tenantId, id, notes(from, 500), NOW);
    await store.addSteps(tenantId, id, [step('newest', 'object')], NOW);
    const rows = await store.children(tenantId, id);
    const steps = rows.filter((row) => row.kind === 'session_agent_step').map((row) => (row.input as { eventId: string }).eventId);
    expect(steps).toHaveLength(RUN_STEPS_READ_MAX);
    expect([steps[0], steps.at(-1)]).toEqual(['x1', 'newest']);
    expect(rows.filter((row) => row.kind === 'session_agent_check')).toHaveLength(1);
  });

  it('regression: a review\'s read-backs replace the earlier ones, and nothing else goes', async () => {
    const id = await seeded('one', NOW);
    const other = await seeded('two', NOW);
    await store.addSteps(tenantId, id, [step('old', 'object')], ago(1));
    await store.addSteps(tenantId, id, [step('new', 'object')], NOW);
    await store.addSteps(tenantId, other, [step('old', 'object')], ago(1));
    const held = async (run: number) => (await store.children(tenantId, run)).flatMap((row) => (row.input as { eventId?: string }).eventId ?? []);
    await store.saveReview(tenantId, id, reviewAt(NOW), [], NOW);
    expect(await held(id)).toEqual(['e1', 'c1', 'new']);
    await store.saveReview(tenantId, id, reviewAt(ago(-1)), [], NOW);
    expect(await held(id)).toEqual(['e1', 'c1']);
    expect(await held(other)).toEqual(['e1', 'c1', 'old']);
  });

  it('regression: a review that read the board before the stored one changes nothing', async () => {
    const id = await seeded('one', ago(5));
    const check = (await store.children(tenantId, id)).find((row) => row.kind === 'session_agent_check')!;
    await store.addSteps(tenantId, id, [step('older', 'object')], ago(2));
    await store.addSteps(tenantId, id, [step('newer', 'object')], ago(1));
    const cited = (await store.children(tenantId, id)).at(-1)!.id;
    const passed = (evidence: number) => [{ checkId: check.id, status: 'succeeded' as const, output: { evidence: [evidence] } }];
    await store.saveReview(tenantId, id, reviewAt(ago(1), 'second'), passed(cited), NOW);
    const stored = await mine();
    await store.addSteps(tenantId, id, [step('straggler', 'object')], ago(3));
    await store.saveReview(tenantId, id, reviewAt(ago(2), 'first'), passed(cited - 1), NOW);
    const left = await mine();
    expect(left.filter((row) => (row.input as { eventId?: string }).eventId !== 'straggler')).toEqual(stored);
    expect(left).toHaveLength(stored.length + 1);
    expect((await store.find(tenantId, id))!.output!.review!.model).toBe('second');
  });
});

describe('retention', () => {
  const sweep = async () => {
    const failed: unknown[] = [];
    await runSessionAgentRunRetention(db, NOW, (_name, error) => failed.push(error));
    expect(failed).toEqual([]);
  };
  /** How many days this tenant's plan keeps history, as every other history purge reads it. */
  const planDays = async () => [...await tenantsByHistoryWindow(db, NOW)].find(([, ids]) => ids.includes(tenantId))![0];

  it('regression: a run is kept for as long as the tenant\'s plan keeps history, then goes with everything under it', async () => {
    await db.update(tenants).set({ plan: 'teams', billingStatus: 'active' }).where(eq(tenants.id, tenantId));
    const days = await planDays();
    expect(days).toBeGreaterThan(365);
    const old = ago((days + 1) * DAY_MS);
    await seeded('old', old);
    const recent = await seeded('recent', ago((days - 1) * DAY_MS));
    await db.insert(runs).values({ tenantId, kind: 'job', status: 'succeeded', updatedAt: old });
    await sweep();
    const left = await mine();
    expect(left.filter((row) => row.kind === 'session_agent').map(({ id }) => id)).toEqual([recent]);
    expect(left.filter((row) => row.parentRunId !== null)).toHaveLength(4);
    expect(left.filter((row) => row.kind === 'job')).toHaveLength(1);
  });

  it('regression: a long run that still reports is active, however long ago it started', async () => {
    const id = await seeded('long', ago((await planDays() + 1) * DAY_MS));
    await store.touch(tenantId, id, NOW);
    await sweep();
    expect(await mine()).toHaveLength(5);
  });

  it('regression: a deleted session keeps its runs while it can be restored, and loses them once it is purged', async () => {
    const id = await seeded('one', ago(DAY_MS));
    await store.move(tenantId, id, ['running'], 'succeeded', {}, ago(DAY_MS));
    await db.update(creationSessions).set({ status: 'deleted', archivedAt: NOW }).where(eq(creationSessions.id, sessionId));
    await sweep();
    expect(await mine()).toHaveLength(5);
    await db.delete(creationSessions).where(eq(creationSessions.id, sessionId));
    await sweep();
    expect(await mine()).toEqual([]);
  });

  it('regression: a purged session\'s run that is still reporting is left until it stops', async () => {
    await seeded('one', NOW);
    await db.delete(creationSessions).where(eq(creationSessions.id, sessionId));
    await sweep();
    expect(await mine()).toHaveLength(5);
  });
});
