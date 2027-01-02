/** Where the whole-board write takes the lock on its session. */
import { expect, it } from 'vitest';
import { buildDatabase } from '../../infrastructure/database/connection';
import { creationGraphStatements } from './creationGraphWriter';

it('regression: the whole-graph write locks the session row in its first statement, before it takes any row of the board away', () => {
  const db = buildDatabase({ NEON_DATABASE_URL: 'postgresql://user:pw@localhost/db' } as Parameters<typeof buildDatabase>[0]);
  const [first, ...others] = (creationGraphStatements(db, {
    sessionId: '00000000-0000-4000-8000-000000000001', tenantId: 7, objects: [], connections: [], revision: 3, actorType: 'user', actorRef: 'user-1', authorUserId: 'user-1',
    eventType: 'graph.replaced', eventPayload: {}, idempotencyKey: null, viewport: null,
  }) as Array<{ toSQL(): { sql: string } }>).map((statement) => statement.toSQL().sql.toLowerCase());
  expect(first).toMatch(/^delete from "creation_session_connections" .*= \(select "creation_sessions"\."id" from "creation_sessions" where .* for update\)$/);
  expect(others.join()).not.toContain('for update');
});
