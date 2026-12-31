import { describe, expect, it } from 'vitest';
import type { SQL } from 'drizzle-orm';
import { PgDialect } from 'drizzle-orm/pg-core';
import { fakeDb } from '../../../test/fakeDb';
import type { Db } from '../../infrastructure/database/connection';
import { queryErrorLog } from './errorLogQuery';

const dialect = new PgDialect();

describe('searching the error log', () => {
  it('regression: the "Reference" id a 500 shows the user finds its row', async () => {
    const db = fakeDb([[], [{ n: 0 }]]);
    await queryErrorLog(db as unknown as Db, { q: ' 9db4ece1ef5b ' });

    const query = dialect.sqlToQuery(db.calls[0]!.where as SQL);
    expect(query.sql).toMatch(/"context"->>'errorId' = \$\d+/);
    // Exact, not a LIKE term; the text columns keep their substring match.
    expect(query.params).toContain('9db4ece1ef5b');
    expect(query.params).toContain('%9db4ece1ef5b%');
  });
});
