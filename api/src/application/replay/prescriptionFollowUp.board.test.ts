/** The board of a sequence that a follow-up enrols contacts into. */
import { beforeEach, expect, it, vi } from 'vitest';
import { fakeDb } from '../../../test/fakeDb';
import type { Env } from '../../env';
import type { Db } from '../../infrastructure/database/connection';

const mocks = vi.hoisted(() => ({
  written: vi.fn(async () => undefined),
  known: vi.fn(async () => ({ matched: [{ contactId: 'c-ana', name: 'Ana', email: 'ana@example.com', visitorIds: ['v1'] }], unmatched: 0, anonymous: 0 })),
}));
vi.mock('../creation/boardWrittenDirectly', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../creation/boardWrittenDirectly')>()), boardWrittenDirectly: mocks.written,
}));
vi.mock('./resolveKnownContacts', () => ({ resolveKnownContacts: mocks.known }));
vi.mock('./replayDatabase', () => ({ replayTelemetryDb: (_env: unknown, db: unknown) => db }));

import { enrolFollowUp } from './prescriptionFollowUp';

const ENV = {} as Env;
const SEQUENCE = 'bbbbbbbb-cccc-4ddd-8eee-000000000001';

const enrol = async (enrolments: unknown[]) => {
  const db = fakeDb([[{ id: SEQUENCE, sessionId: 'sess-1', content: { title: 'Follow up', enrolments } }], [{ visitorId: 'v1' }]]);
  const added = await enrolFollowUp(
    ENV, db as unknown as Db,
    { tenantId: 7, siteId: '11111111-2222-4333-8444-555555555555' },
    { pagePath: '/pricing' } as Parameters<typeof enrolFollowUp>[3],
    { sequenceObjectId: SEQUENCE, now: new Date('2027-01-02T12:00:00.000Z') },
  );
  return { db, added };
};

beforeEach(() => { mocks.written.mockClear(); });

it('regression: the board is refreshed once, after its card and its revision are written', async () => {
  const { db, added } = await enrol([]);
  expect(added).toBe(1);
  expect(db.calls.filter(({ kind }) => kind === 'update')).toHaveLength(2);
  expect(mocks.written.mock.calls).toEqual([[db, ENV, { tenantId: 7, sessionId: 'sess-1' }]]);
});

it('regression: nobody new enrolled leaves the board alone', async () => {
  const { added } = await enrol([{ contactRef: 'ana@example.com', name: 'Ana', enrolledAtISO: '2027-01-01T00:00:00.000Z', stepsSent: 0 }]);
  expect(added).toBe(0);
  expect(mocks.written).not.toHaveBeenCalled();
});
