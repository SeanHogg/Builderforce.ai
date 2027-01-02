/** An old link to a session that was merged into another, over HTTP. Where it went is faked. */
import { Hono } from 'hono';
import { beforeEach, expect, it, vi } from 'vitest';

const merged = vi.hoisted(() => vi.fn());
vi.mock('../../../application/creation/mergedSession', () => ({ mergedSessionOf: merged }));

import type { HonoEnv } from '../../../env';
import type { SessionAccess } from '../../../application/creation/sessionAccess';
import { mergedSessionAnswer } from './mergedSessionAnswer';

const OLD = '11111111-1111-4111-8111-111111111111';
const NEW = '22222222-2222-4222-8222-222222222222';
const accessTo = (status: string) => ({ role: 'owner', session: { id: OLD, tenantId: 11, status } }) as unknown as SessionAccess;

async function open(access: SessionAccess | null, id = OLD) {
  const app = new Hono<HonoEnv>();
  app.use('*', async (c, next) => { c.set('tenantId', 9); c.set('userId', 'ann'); await next(); });
  app.get('/:id', async (c) => (await mergedSessionAnswer({} as never, c, access)) ?? c.json({ as: 'usual' }));
  const res = await app.request(`/${id}`, {}, {});
  return { status: res.status, body: await res.json() };
}

beforeEach(() => { merged.mockReset().mockResolvedValue(null); });

it('regression: who may open the merged session is brought to it, whether they were in the old one or not', async () => {
  merged.mockResolvedValue({ id: NEW });
  const answer = { status: 404, body: { error: 'Session not found', code: 'session_merged', details: { mergedInto: NEW } } };
  expect(await open(accessTo('archived'))).toEqual(answer);
  expect(merged).toHaveBeenLastCalledWith({}, {}, { tenantId: 9, userId: 'ann' }, { id: OLD, tenantId: 11 });
  expect(await open(null)).toEqual(answer);
  expect(merged).toHaveBeenLastCalledWith({}, {}, { tenantId: 9, userId: 'ann' }, { id: OLD, tenantId: 9 });
});

it('regression: who may not open it gets the answer for a session that is not there', async () => {
  merged.mockResolvedValue({ id: null });
  expect(await open(accessTo('archived'))).toEqual({ status: 404, body: { error: 'Session not found' } });
});

it('an active session, an archived one that was not merged, and no session at all are answered as ever', async () => {
  const usual = { status: 200, body: { as: 'usual' } };
  expect(await open(accessTo('active'))).toEqual(usual);
  expect(await open(null, 'not-an-id')).toEqual(usual);
  expect(merged).not.toHaveBeenCalled();
  expect(await open(accessTo('archived'))).toEqual(usual);
});
