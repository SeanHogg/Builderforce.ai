/** The area of work a cloud agent belongs to, through the real create and patch routes on real Postgres (PGlite). */
import { Hono } from 'hono';
import { eq } from 'drizzle-orm';
import { beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

const handle = vi.hoisted(() => ({ db: undefined as unknown }));
vi.mock('../middleware/authMiddleware', () => ({
  authMiddleware: async (c: { req: { header(name: string): string | undefined }; set(key: string, value: unknown): void }, next: () => Promise<void>) => {
    c.set('db', handle.db);
    c.set('tenantId', Number(c.req.header('x-tenant')));
    c.set('userId', 'olive');
    await next();
  },
  requireRole: () => async (_c: unknown, next: () => Promise<void>) => next(),
  requestActor: () => ({ actorUserId: 'olive' }),
}));
vi.setConfig({ hookTimeout: 300_000, testTimeout: 60_000 });

import { AGENT_AREAS } from '@builderforce/agent-world/identity';
import type { Db } from '../../infrastructure/database/connection';
import { ideAgents, tenants } from '../../infrastructure/database/schema';
import { fullSchemaDatabase } from '../../test/pgliteSchema';
import { errorHandler } from '../middleware/errorHandler';
import { createWorkforceRoutes } from './workforceRoutes';

type Answer = { id: string; area: string | null; name: string; issues?: { path: string }[] };

let db: Db;
let app: Hono;
let tenantId: number;

beforeAll(async () => {
  db = (await fullSchemaDatabase()).db;
  handle.db = db;
  app = new Hono().route('/workforce', createWorkforceRoutes() as never) as unknown as Hono;
  app.onError(errorHandler as never);
});

beforeEach(async () => {
  const slug = `agent-area-${crypto.randomUUID()}`;
  const [tenant] = await db.insert(tenants).values({ name: slug, slug }).returning({ id: tenants.id });
  tenantId = tenant!.id;
});

async function send(method: 'POST' | 'PATCH', path: string, body: Record<string, unknown>) {
  const response = await app.request(`/workforce${path}`, {
    method, headers: { 'content-type': 'application/json', 'x-tenant': String(tenantId) }, body: JSON.stringify(body),
  }, {} as never);
  return { status: response.status, answer: await response.json() as Answer };
}
const create = (body: Record<string, unknown>) => send('POST', '/agents', { name: 'Ada', ...body });
const patch = (id: string, body: Record<string, unknown>) => send('PATCH', `/agents/${id}`, body);
const stored = () => db.select({ name: ideAgents.name, area: ideAgents.area }).from(ideAgents).where(eq(ideAgents.tenantId, tenantId));

describe('regression: the area of a cloud agent', () => {
  it.each(AGENT_AREAS)('create stores and returns %s', async (area) => {
    const { status, answer } = await create({ area });
    expect(status).toBe(201);
    expect(answer.area).toBe(area);
    expect(await stored()).toEqual([{ name: 'Ada', area }]);
  });

  it('create without an area stores none', async () => {
    const { status, answer } = await create({});
    expect(status).toBe(201);
    expect(answer.area).toBeNull();
    expect(await stored()).toEqual([{ name: 'Ada', area: null }]);
  });

  it('create refuses an unknown area, and no agent is made', async () => {
    const { status, answer } = await create({ area: 'sales' });
    expect(status).toBe(400);
    expect(answer.issues?.map(({ path }) => path)).toEqual(['area']);
    expect(await stored()).toEqual([]);
  });

  it('patch stores and returns another area, and null takes it away', async () => {
    const { answer: { id } } = await create({ area: 'make' });
    const moved = await patch(id, { area: 'reach' });
    expect([moved.status, moved.answer.area]).toEqual([200, 'reach']);
    expect(await stored()).toEqual([{ name: 'Ada', area: 'reach' }]);

    const cleared = await patch(id, { area: null });
    expect([cleared.status, cleared.answer.area]).toEqual([200, null]);
    expect(await stored()).toEqual([{ name: 'Ada', area: null }]);
  });

  it('patch without an area leaves it as it is', async () => {
    const { answer: { id } } = await create({ area: 'make' });
    const { status, answer } = await patch(id, { name: 'Ada Two' });
    expect([status, answer.area]).toEqual([200, 'make']);
    expect(await stored()).toEqual([{ name: 'Ada Two', area: 'make' }]);
  });

  it('regression: a built-in agent keeps its own area, and the rest of it can still be changed', async () => {
    const { answer: { id } } = await create({});
    await db.update(ideAgents).set({ builtinKind: 'cto' }).where(eq(ideAgents.id, id));
    for (const area of ['reach', null]) {
      expect((await patch(id, { name: 'Ada Two', area })).status).toBe(409);
    }
    expect(await stored()).toEqual([{ name: 'Ada', area: null }]);
    expect((await patch(id, { name: 'Ada Two' })).status).toBe(200);
    expect(await stored()).toEqual([{ name: 'Ada Two', area: null }]);
  });

  it('patch refuses an unknown area, and changes nothing else it was sent', async () => {
    const { answer: { id } } = await create({ area: 'make' });
    const { status, answer } = await patch(id, { name: 'Ada Two', area: 'sales' });
    expect(status).toBe(400);
    expect(answer.issues?.map(({ path }) => path)).toEqual(['area']);
    expect(await stored()).toEqual([{ name: 'Ada', area: 'make' }]);
  });
});
