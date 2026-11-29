/**
 * The SQL form of `decayWeight` (see `recencyDecay.ts`) — the ONE place the half-life formula
 * is spelled for the database. The decay-weighted routing rebuild aggregates in-database
 * (pulling every row to TS would be an unbounded read), so it needs the same
 * `0.5^(age / half-life)` the TS side evaluates, with the same `ROUTING_HALF_LIFE_DAYS`.
 *
 * Returns a plain SQL string so this package stays drizzle-free: the caller wraps it
 * (`sql.raw(...)`) and passes its own column expression. Future timestamps clamp to age 0,
 * matching `decayWeight` (a clock skew never inflates evidence). PURE.
 */

import { ROUTING_HALF_LIFE_DAYS } from './recencyDecay.js';

const DAY_SECONDS = 24 * 60 * 60;

/** SQL expression (float8) for the decay weight of an observation stamped `timestampSql`:
 *  1 now, 0.5 one half-life ago. `timestampSql` must be a trusted SQL expression, never user input. */
export function decayWeightSql(timestampSql: string, halfLifeDays: number = ROUTING_HALF_LIFE_DAYS): string {
  // `decayWeight` (memory's) gives 1 for a non-positive / non-finite half-life: no decay, never a divide by zero.
  if (!Number.isFinite(halfLifeDays) || halfLifeDays <= 0) return '1::float8';
  const halfLifeSeconds = halfLifeDays * DAY_SECONDS;
  return `power(0.5::float8, greatest(extract(epoch from (now() - ${timestampSql}))::float8, 0) / ${halfLifeSeconds})`;
}
