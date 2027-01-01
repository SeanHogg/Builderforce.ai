/**
 * The workspace every `sessionAgents*.pglite.test.ts` works in: the real routes over the whole schema on PGlite, one board of two
 * connected cards made anew before each test, and the calls the cases are written in. Importing it registers its hooks. The
 * mocked boundaries are in `sessionAgents.mocks.test-util.ts`: `vi.mock` has to stand in the test file itself.
 */
import { Hono } from 'hono';
import { eq } from 'drizzle-orm';
import { beforeAll, beforeEach, expect } from 'vitest';
import type { Db } from '../../infrastructure/database/connection';
import {
  creationSessionConnections, creationSessionObjects, creationSessions, memberships, objects, tenants, users,
} from '../../infrastructure/database/schema';
import { SESSION_MEMBER_KIND, SESSION_OBJECT_KIND } from '../../application/creation/sessionMembers';
import { fullSchemaDatabase } from '../../test/pgliteSchema';
import { errorHandler } from '../middleware/errorHandler';
import { createSessionAgentRoutes } from './sessionAgentRoutes';
import { createSessionAgentRunRoutes } from './sessionAgentRunRoutes';
import { createWorkforceCanvasToolRoutes } from './workforceCanvasToolRoutes';

export const env = {} as never;
export const SEAT = 'seat:finance';
export const allowAll = { objects: {}, default: 'edit', askFirst: [] };

export let db: Db;
let app: Hono;
export let tenantId: number;
export let SESSION: string;
export let CARD: string;
export let OTHER: string;
export let EDGE: string;
export let n = 0;

beforeAll(async () => {
  db = (await fullSchemaDatabase()).db;
  // neon-http's atomic `batch` has no PGlite twin; the statements are the same, run in order.
  Object.assign(db, { batch: async (statements: Array<PromiseLike<unknown>>) => { for (const statement of statements) await statement; } });
  app = (new Hono()
    .route('/sessions', createSessionAgentRoutes(db) as never)
    .route('/sessions', createSessionAgentRunRoutes(db) as never)
    .route('/canvas-tool', createWorkforceCanvasToolRoutes(db) as never)) as unknown as Hono;
  app.onError(errorHandler as never);
});

/** A workspace with one board: olive owns it, eddie edits it, victor views it. */
beforeEach(async () => {
  n += 1;
  [SESSION, CARD, OTHER, EDGE] = [crypto.randomUUID(), crypto.randomUUID(), crypto.randomUUID(), crypto.randomUUID()];
  const [tenant] = await db.insert(tenants).values({ name: 'Agents', slug: `session-agents-${n}` }).returning({ id: tenants.id });
  tenantId = tenant!.id;
  await db.insert(users).values(['olive', 'eddie', 'victor'].map((name) => ({ id: who(name), email: `${who(name)}@example.test` })));
  await db.insert(creationSessions).values({ id: SESSION, tenantId, title: 'Budget' });
  await db.insert(creationSessionObjects).values([CARD, OTHER].map((id, index) => ({
    id, sessionId: SESSION, kind: 'sticky', canvasData: { x: index * 400, y: 0, width: 320, height: 220 }, content: { title: `Card ${index}` },
  })));
  await db.insert(creationSessionConnections).values({ id: EDGE, sessionId: SESSION, sourceObjectId: CARD, targetObjectId: OTHER, kind: 'reference' });
  const [object] = await db.insert(objects).values({ tenantId, kind: SESSION_OBJECT_KIND, refId: SESSION, domain: 'canvas' }).returning({ id: objects.id });
  await db.insert(memberships).values(([['olive', 'owner'], ['eddie', 'editor'], ['victor', 'viewer']] as const).map(([name, role]) => ({
    tenantId, objectId: object!.id, memberKind: SESSION_MEMBER_KIND, memberRef: who(name), role, state: 'active',
  })));
});

export const who = (name: string) => `${name}-${n}`;
export async function send(as: string, method: string, path: string, body?: unknown, jti?: string): Promise<{ status: number; body: any }> {
  const res = await app.request(path, {
    method, headers: { 'content-type': 'application/json', 'x-tenant': String(tenantId), 'x-user': who(as), ...(jti ? { 'x-jti': jti } : {}) },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  }, env);
  return { status: res.status, body: await res.json() };
}
export const save = (over: Record<string, unknown> = {}, as = 'eddie') =>
  send(as, 'PUT', `/sessions/${SESSION}/agents`, { agentKind: 'builtin', agentRef: SEAT, name: 'Finance', instructions: 'Fix the budget', access: allowAll, ...over });
/** Who `tool` calls as unless told otherwise: the seat, inside a run once `inRun` started one. */
let caller: Record<string, unknown> = { id: SEAT };
beforeEach(() => { caller = { id: SEAT }; });
export const tool = (name: string, args: unknown, agent: Record<string, unknown> = caller) =>
  send('eddie', 'POST', '/canvas-tool', { sessionId: SESSION, tool: name, arguments: args, agent });
/** Running takes the board's `runner` role, one above the editor eddie starts as. */
export const makeRunner = () => db.update(memberships).set({ role: 'runner' }).where(eq(memberships.memberRef, who('eddie')));
/** Start a run of the seat, so its calls are served. */
export async function inRun(): Promise<void> {
  await makeRunner();
  const started = await send('eddie', 'POST', `/sessions/${SESSION}/agent-runs`, { agentRef: SEAT, runtime: { id: 'rt-1' } });
  expect(started.status).toBe(201);
  caller = started.body.brief.canvasTool.agent;
}
/** The board's rows as they are in the database. */
export const stored = async () => ({
  objects: (await db.select().from(creationSessionObjects).where(eq(creationSessionObjects.sessionId, SESSION))).sort((a, b) => a.id.localeCompare(b.id)),
  connections: await db.select().from(creationSessionConnections).where(eq(creationSessionConnections.sessionId, SESSION)),
});
/** The `status` field an edit sets: undefined until one lands. */
export const statusOf = async (id: string) => ((await stored()).objects.find((object) => object.id === id)?.content as { status?: string } | undefined)?.status;

/** Every way a tool can reach CARD, by itself or through its connection to OTHER. */
export const attempts = (): Array<[string, unknown]> => [
  ['canvas.objects.update', { objectId: CARD, fields: { status: 'Done' } }],
  ['canvas.objects.delete', { objectId: CARD }],
  ['canvas.objects.delete', { objectId: OTHER }],
  ['canvas.objects.arrange', {}],
  ['canvas.objects.connect', { sourceId: OTHER, targetId: CARD }],
  ['canvas.objects.disconnect', { connectionId: EDGE }],
];
