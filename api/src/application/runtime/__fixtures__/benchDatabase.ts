/**
 * The cloud bench driver's database, shared by its unit test and its bench suite: the full API schema on PGlite, with the
 * env-resolved core handle (`buildDatabase`, the seam the PGlite sweep tests use) pointed at that same database so the host's
 * env-keyed reads reach the seeded rows. A test file mocks the connection module with ONE line:
 *
 *   vi.mock('../../infrastructure/database/connection', async (original) => (await import('./__fixtures__/benchDatabase')).withBenchCore(await original()));
 *
 * (`vi.mock` is hoisted per file, so the call stays in each file; the factory's body lives here.)
 */
import type { Db } from '../../../infrastructure/database/connection';
import { fullSchemaDatabase } from '../../../test/pgliteSchema';
import { fakeCronKv } from './fakeCronKv';

let core: unknown;

/** The connection module with `buildDatabase` answering the bench database (built by {@link benchDatabase}). */
export function withBenchCore<T extends object>(original: T): T & { buildDatabase: () => unknown } {
  return {
    ...original,
    buildDatabase: () => {
      if (!core) throw new Error('the bench database is not built yet');
      return core;
    },
  };
}

/** A fresh full-schema database, also served to `buildDatabase`, with the shared in-memory KV env. */
export async function benchDatabase(): Promise<{ env: ReturnType<typeof fakeCronKv>['env']; db: Db }> {
  const { db } = await fullSchemaDatabase();
  core = db;
  return { env: fakeCronKv().env, db: db as Db };
}
