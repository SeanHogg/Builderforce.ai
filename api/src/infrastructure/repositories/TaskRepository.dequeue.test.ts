/**
 * `dequeueNextReady` — the GET /tasks/next feed — rendered to SQL. It claims a ticket
 * for whoever asks, with no way to enforce a write scope, so a write-scoped ticket
 * (`tasks.write_paths` set: a server-conversion ticket) must never be handed out.
 */
import { describe, expect, it } from 'vitest';
import { PgDialect } from 'drizzle-orm/pg-core';
import { sql, type SQL } from 'drizzle-orm';
import { asProjectId } from '../../domain/shared/types';
import { TaskRepository } from './TaskRepository';

const dialect = new PgDialect();

function recordingDb() {
  const wheres: unknown[] = [];
  const select = {
    from: () => select,
    where: (w: unknown) => { wheres.push(w); return select; },
    orderBy: () => select,
    limit: () => select,
    for: () => sql`(select 1)`,
  };
  const update = {
    set: () => update,
    where: () => update,
    returning: async () => [],
  };
  return { wheres, db: { select: () => select, update: () => update } as never };
}

describe('TaskRepository.dequeueNextReady', () => {
  it('regression: never hands out a write-scoped ticket (write_paths must be null)', async () => {
    const { wheres, db } = recordingDb();
    await new TaskRepository(db).dequeueNextReady([asProjectId(7)]);
    expect(wheres).toHaveLength(1);
    const { sql: text } = dialect.sqlToQuery(wheres[0] as SQL);
    expect(text).toContain('"write_paths" is null');
    expect(text).toContain('"status" =');
    expect(text).toContain('"project_id" in');
  });

  it('claims nothing for an empty project list', async () => {
    const { wheres, db } = recordingDb();
    await expect(new TaskRepository(db).dequeueNextReady([])).resolves.toBeNull();
    expect(wheres).toHaveLength(0);
  });
});
