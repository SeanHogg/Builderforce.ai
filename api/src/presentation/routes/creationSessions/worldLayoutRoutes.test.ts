/**
 * `GET` and `PATCH /api/creation-sessions/world-layout` through the whole creation-session router, so their place ahead of its `/:id`
 * routes is proved too. Only storage is faked; the use case, its rule and its cache are the real ones.
 */
import { Hono } from 'hono';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { AREA_SLACK, DESIGN_LAYOUT, ISLAND, groundSettled, type SessionAreaRect, type WorldLayout } from '@builderforce/creation-canvas-contract';
import type { LayoutStep } from '../../../application/creation/worldLayout';

vi.mock('../../middleware/authMiddleware', () => ({
  authMiddleware: async (c: any, next: any) => {
    c.set('tenantId', Number(c.req.header('x-tenant')));
    c.set('segmentId', '99999999-9999-4999-8999-999999999999');
    c.set('userId', 'ann');
    c.set('role', c.req.header('x-role') ?? 'developer');
    await next();
  },
  requireRole: (minimum: string) => async (c: any, next: any) => {
    const order = ['viewer', 'contributor', 'developer', 'manager', 'owner'];
    return order.indexOf(c.get('role')) >= order.indexOf(minimum) ? next() : c.json({ error: 'role' }, 403);
  },
}));

const kept = vi.hoisted(() => ({ value: undefined as unknown, sessions: [] as unknown[], reads: 0, writes: 0 }));
vi.mock('../../../infrastructure/repositories/WorldLayoutRepository', () => ({
  createWorldLayoutStore: () => ({
    read: async () => { kept.reads += 1; return kept.value; },
    change: async (_ground: unknown, _user: string, step: (stored: unknown, sessions: readonly SessionAreaRect[]) => LayoutStep<unknown>) => {
      const { keep, answer } = step(kept.value, kept.sessions as SessionAreaRect[]);
      if (keep) { kept.value = keep; kept.writes += 1; }
      return answer;
    },
  }),
}));

import { errorHandler } from '../../middleware/errorHandler';
import { createCreationSessionRoutes } from '../creationSessionRoutes';

const SEAT = ISLAND.rectOf(ISLAND.seats[0]!);
/** On open ground, at a position as it is kept: two decimals. */
const LAMP = { kind: 'lamp', x: groundSettled(SEAT.x + 2), z: groundSettled(SEAT.y + 2) } as const;

let tenant = 7_000;
async function send(method: string, body?: unknown, role = 'developer'): Promise<{ status: number; body: any }> {
  const host = new Hono();
  host.route('/api/creation-sessions', createCreationSessionRoutes({} as never) as never);
  host.onError(errorHandler as never);
  const res = await host.request('/api/creation-sessions/world-layout', {
    method, headers: { 'content-type': 'application/json', 'x-role': role, 'x-tenant': String(tenant) }, ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  }, {}, { waitUntil: () => undefined, passThroughOnException: () => undefined, props: {} } as never);
  return { status: res.status, body: await res.json() };
}

beforeEach(() => {
  // A workspace of its own for each test: the cache in front of the store is real.
  tenant += 1;
  Object.assign(kept, { value: undefined, sessions: [], reads: 0, writes: 0 });
});

describe('GET /world-layout', () => {
  it('answers the design\'s own ground where nobody changed anything, and who may change it', async () => {
    expect(await send('GET')).toEqual({ status: 200, body: { layout: DESIGN_LAYOUT, canEdit: true } });
    expect((await send('GET', undefined, 'viewer')).body.canEdit).toBe(false);
    expect((await send('GET', undefined, 'contributor')).body.canEdit).toBe(false);
  });
});

describe('PATCH /world-layout', () => {
  it('keeps a step for everybody, and the next read has it', async () => {
    await send('GET');
    const { status, body } = await send('PATCH', { decor: { 'd-1': LAMP } });
    expect(status).toBe(200);
    expect(body).toEqual({ layout: { ...DESIGN_LAYOUT, decor: { 'd-1': LAMP } }, canEdit: true });
    expect((await send('GET', undefined, 'viewer')).body.layout.decor).toEqual({ 'd-1': LAMP });
  });

  it('regression: two people who change different things both keep what they did', async () => {
    await send('PATCH', { decor: { 'd-1': LAMP } });
    await send('PATCH', { scenery: { 'pine:4': { off: true } } });
    expect(kept.value as WorldLayout).toEqual({ things: {}, scenery: { 'pine:4': { off: true } }, decor: { 'd-1': LAMP } });
  });

  it('a finer position is rounded: what is judged, what is kept and what is answered are the same one', async () => {
    const { body } = await send('PATCH', { decor: { 'd-1': { ...LAMP, x: LAMP.x + 0.004 } } });
    expect(body.layout.decor).toEqual({ 'd-1': LAMP });
    expect((kept.value as WorldLayout).decor).toEqual({ 'd-1': LAMP });
    const kiosk = { x: LAMP.x, z: LAMP.z, w: 2, d: 2 };
    /** A session a kiosk may stand at most this far past `kiosk.x` beside: ground up to the slack is not shared. */
    const sessionAllowing = (past: number) => [{ x: kiosk.x + kiosk.w / 2 + past - AREA_SLACK, y: SEAT.y, w: 2, h: 4 }];
    const put = (past: number) => send('PATCH', { things: { 'kiosk:k1': { ...kiosk, x: kiosk.x + past } } });
    // Rounded down it is free, as fine as it was sent it is not.
    Object.assign(kept, { value: undefined, sessions: sessionAllowing(0.002) });
    expect(await put(0.004)).toMatchObject({ status: 200, body: { layout: { things: { 'kiosk:k1': kiosk } } } });
    expect((kept.value as WorldLayout).things).toEqual({ 'kiosk:k1': kiosk });
    // Rounded up it is not free, as fine as it was sent it would be. What was kept stays.
    kept.sessions = sessionAllowing(0.008);
    expect(await put(0.006)).toMatchObject({ status: 409, body: { details: { refusal: { reason: 'taken', by: 'session' } } } });
    expect((kept.value as WorldLayout).things).toEqual({ 'kiosk:k1': kiosk });
  });

  it('refuses ground that is taken and says by what, and writes nothing', async () => {
    expect(await send('PATCH', { decor: { 'd-1': { ...LAMP, x: 0, z: 0 } } })).toMatchObject({
      status: 409, body: { code: 'world_layout_refused', details: { refusal: { reason: 'taken', id: 'd-1', by: 'hq' } } },
    });
    kept.sessions = [{ x: SEAT.x, y: SEAT.y, w: 14, h: 10 }];
    expect(await send('PATCH', { things: { 'kiosk:k1': { x: SEAT.x + 5, z: SEAT.y + 5, w: 3, d: 3 } } })).toMatchObject({
      status: 409, body: { details: { refusal: { reason: 'taken', by: 'session' } } },
    });
    expect(kept.writes).toBe(0);
  });

  it('regression: a step that expects the ground as it was is refused once somebody changed it, and their change stays', async () => {
    const there = { ...LAMP, x: groundSettled(LAMP.x + 1) };
    await send('PATCH', { decor: { 'd-1': LAMP } });
    expect((await send('PATCH', { decor: { 'd-1': there }, expected: { decor: { 'd-1': LAMP } } })).body.layout.decor).toEqual({ 'd-1': there });
    expect(await send('PATCH', { decor: { 'd-1': null }, expected: { decor: { 'd-1': LAMP } } })).toMatchObject({
      status: 409, body: { code: 'world_layout_refused', details: { refusal: { reason: 'changed', id: 'd-1' } } },
    });
    // What was taken away meanwhile is a change too, and so is what was put back.
    expect((await send('PATCH', { decor: { 'd-2': LAMP }, expected: { decor: { 'd-2': LAMP } } })).status).toBe(409);
    expect((await send('PATCH', { decor: { 'd-1': LAMP }, expected: { decor: { 'd-1': null } } })).status).toBe(409);
    expect((kept.value as WorldLayout).decor).toEqual({ 'd-1': there });
    expect(kept.writes).toBe(2);
  });

  it('regression: who sends no expectation changes whatever stands there, as before', async () => {
    await send('PATCH', { decor: { 'd-1': LAMP } });
    await send('PATCH', { decor: { 'd-1': { ...LAMP, x: groundSettled(LAMP.x + 1) } } });
    expect((await send('PATCH', { decor: { 'd-1': null } })).body.layout.decor).toEqual({});
  });

  it('regression: an expectation that cannot be read is no change', async () => {
    expect((await send('PATCH', { decor: { 'd-1': LAMP }, expected: { decor: { 'd-1': { kind: 'castle' } } } })).status).toBe(400);
    expect(kept.writes).toBe(0);
  });

  it('takes a workspace role, and a change it can read', async () => {
    expect((await send('PATCH', { decor: { 'd-1': LAMP } }, 'contributor')).status).toBe(403);
    expect((await send('PATCH', { decor: { 'd-1': { kind: 'castle' } } })).status).toBe(400);
    expect(kept.writes).toBe(0);
  });
});
