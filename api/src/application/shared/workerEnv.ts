import type { Env } from '../../env';

/** The minimum a sweep typed on a NARROW env must carry to reach the database. */
export type DatabaseBindings = Pick<Env, 'NEON_DATABASE_URL'>;

/**
 * The Worker's full {@link Env}, for a caller typed on only the bindings it reads (a sweep declares
 * `{ NEON_DATABASE_URL }` and no more). At runtime every such env IS the full one; the widening
 * lives here ONCE, typed, so a sweep carries no double cast to the database builder's parameter
 * type of its own (O12). Callers still call `buildDatabase(workerEnv(env))`.
 */
export function workerEnv(env: DatabaseBindings): Env {
  return env as Env;
}
