/**
 * Parity of the two spellings of the routing half-life decay: `decayWeight` (TS, used by the incremental fold and
 * the ranker) and `decayWeightSql` (in-database, used by the decay-weighted rebuild in `routingReconcile.ts`).
 * The SQL side is evaluated by REAL Postgres (PGlite) with `now()` fixed per statement, so the age is exact.
 */
import { PGlite } from '@electric-sql/pglite';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { ROUTING_HALF_LIFE_DAYS, decayWeight, decayWeightSql } from '@builderforce/learned-routing';

vi.setConfig({ hookTimeout: 60_000, testTimeout: 60_000 });

const HOUR_S = 3600;
const DAY_S = 86_400;
const HALF_LIFE_S = ROUTING_HALF_LIFE_DAYS * DAY_S;
const AGES_S = [0, HOUR_S, DAY_S, HALF_LIFE_S, 4 * HALF_LIFE_S];

let pg: PGlite;

beforeAll(async () => {
  pg = new PGlite();
  await pg.query('select 1');
});
afterAll(async () => {
  await pg.close();
});

describe('decayWeightSql', () => {
  it('regression: SQL decay weight matches decayWeight', async () => {
    for (const ageS of AGES_S) {
      const expr = decayWeightSql(`(now() - interval '${ageS} seconds')`);
      const { rows } = await pg.query<{ w: number }>(`select ${expr} as w`);
      expect(Math.abs(Number(rows[0]!.w) - decayWeight(ageS * 1000))).toBeLessThan(1e-9);
    }
  });

  it('regression: a future timestamp weighs 1 in SQL, as in decayWeight', async () => {
    const expr = decayWeightSql(`(now() + interval '5 days')`);
    const { rows } = await pg.query<{ w: number }>(`select ${expr} as w`);
    expect(Number(rows[0]!.w)).toBe(1);
    expect(decayWeight(-5 * DAY_S * 1000)).toBe(1);
  });

  it.each([0, -3, Number.NaN])('regression: half-life %s weighs 1 in SQL (no divide by zero), as decayWeight does', async (halfLifeDays) => {
    const expr = decayWeightSql(`(now() - interval '5 days')`, halfLifeDays);
    const { rows } = await pg.query<{ w: number }>(`select ${expr} as w`);
    expect(Number(rows[0]!.w)).toBe(1);
    expect(decayWeight(5 * DAY_S * 1000, halfLifeDays)).toBe(1);
  });

  it('embeds the column expression and the half-life in seconds once', () => {
    const sqlText = decayWeightSql('"t"."created_at"');
    expect(sqlText).toContain('now() - "t"."created_at"');
    expect(sqlText).toContain(`/ ${HALF_LIFE_S})`);
    expect(decayWeightSql('c', 1)).toContain(`/ ${DAY_S})`);
  });
});
