/** A placement locks the session's row first and the ground after it: the one order of everybody who changes a session's place (`lockGround`). */
import { describe, expect, it } from 'vitest';
import { fakeDb } from '../../../test/fakeDb';
import { openWorldGround } from '../../test/openWorldGround';
import type { Db } from '../database/connection';
import { createWorldSessionStore } from './WorldSessionRepository';

const SESSION = '11111111-1111-4111-8111-111111111111';
const OPEN = openWorldGround(14, 10);
const AREA = { x: OPEN.x, y: OPEN.y, w: 14, h: 10, hue: 200 };
const place = (db: unknown, carried: boolean) =>
  createWorldSessionStore(db as Db).place({ tenantId: 7, segmentId: null }, { sessionId: SESSION, userId: 'ann', area: AREA, ...(carried && { carried }) });

describe('the order of a placement\'s locks', () => {
  it.each([['placed by hand', false], ['carried along', true]])('regression: the session, then the ground (%s)', async (_how, carried) => {
    const db = fakeDb([[{ area: null }]]);
    expect(await place(db, carried)).toMatchObject({ kind: 'placed' });
    expect(db.calls.slice(0, 2).map(({ kind }) => kind)).toEqual(['select', 'execute']);
    expect(db.calls[0]!.chain).toContain('for');
  });

  it('a session that is not there locks no ground', async () => {
    const db = fakeDb();
    expect(await place(db, true)).toEqual({ kind: 'missing' });
    expect(db.calls).toHaveLength(1);
  });
});
