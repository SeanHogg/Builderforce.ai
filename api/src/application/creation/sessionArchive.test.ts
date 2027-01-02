/** Who is told of what happens in a session, and for which workspace. */
import { beforeEach, expect, it, vi } from 'vitest';

const faked = vi.hoisted(() => ({ notify: vi.fn(), members: vi.fn(), world: vi.fn() }));
vi.mock('../notifications/notify', () => ({ notify: faked.notify }));
vi.mock('./sessionMembers', () => ({ listSessionMembers: faked.members }));
vi.mock('./worldSessionsVersion', () => ({ worldSessionsChanged: faked.world }));

import { notifySessionMembers, sessionArchiveChanged } from './sessionArchive';

const db = {} as never, env = {} as never;
/** Works in another workspace than the session is in. */
const ASKER = { tenantId: 9, userId: 'ann' };
const SESSION = { id: 's', tenantId: 11, title: 'Budget' };

beforeEach(() => {
  for (const call of Object.values(faked)) call.mockReset();
  faked.members.mockResolvedValue([{ userId: 'ann', watchState: 'all' }, { userId: 'bob', watchState: 'all' }, { userId: 'cas', watchState: 'mentions' }]);
});

it('regression: a notice belongs to the workspace of its session', async () => {
  await notifySessionMembers(db, env, ASKER, SESSION, { kind: 'creation.comment', title: 'New comment', directUserIds: ['cas'] });
  expect(faked.notify.mock.calls).toEqual([[db, env, { userId: 'cas', tenantId: 11, kind: 'creation.comment', title: 'New comment', body: null, ref: '/create/s' }]]);
});

it('regression: so does the notice that a session was archived, for those who watch all of it', async () => {
  await sessionArchiveChanged(db, env, ASKER, [SESSION], true);
  expect(faked.notify.mock.calls.map(([, , notice]) => notice)).toEqual([expect.objectContaining({ userId: 'bob', tenantId: 11, kind: 'creation.session.archived' })]);
  expect(faked.world).toHaveBeenCalledWith(env, 11);
});
