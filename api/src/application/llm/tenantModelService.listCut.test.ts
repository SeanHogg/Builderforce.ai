/** regression: a tenant model list cut at LIST_ROW_CAP says so, once per load; a full list that lost nothing does not. */
import { drizzle } from 'drizzle-orm/pg-proxy';
import { getTableColumns } from 'drizzle-orm';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { Env } from '../../env';
import type { Db } from '../../infrastructure/database/connection';
import { tenantModels } from '../../infrastructure/database/schema';
import { LIST_ROW_CAP } from '../../domain/shared/boundedInt';

const reported = vi.hoisted(() => [] as Array<{ error: unknown; details: unknown }>);
vi.mock('../observability/caughtErrorReporter', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../observability/caughtErrorReporter')>()),
  reportCaughtError: (error: unknown, details: unknown) => void reported.push({ error, details }),
  reportedFallback: <T>(fallback: T, details: unknown) => (error: unknown) => {
    reported.push({ error, details });
    return fallback;
  },
}));

import { listTenantModels } from './tenantModelService';

const COLUMNS = Object.values(getTableColumns(tenantModels)).map((c) => c.name);

/** A tenant holding `total` models; `count` answers the count query. */
function tenantOf(total: number, count: () => number = () => total) {
  let queries = 0;
  const db = drizzle(async (text) => {
    queries += 1;
    if (text.includes('count(')) return { rows: [[count()]] };
    return { rows: Array.from({ length: Math.min(total, LIST_ROW_CAP) }, (_, i) => COLUMNS.map((c) => (c === 'slug' ? `m${i}` : null))) };
  }) as unknown as Db;
  return { db, queries: () => queries };
}

beforeEach(() => { reported.length = 0; });

describe('listTenantModels past its cap', () => {
  it('regression: reports the cut once per load, with the tenant and the counts', async () => {
    const { db } = tenantOf(LIST_ROW_CAP + 250);
    expect(await listTenantModels({} as Env, db, 7)).toHaveLength(LIST_ROW_CAP);
    await listTenantModels({} as Env, db, 7); // cached: no load, no second report
    expect(reported.map((r) => r.details)).toEqual([{
      source: 'llm/tenantModelService.ts', operation: 'listLimit', context: { tenantId: 7, kept: LIST_ROW_CAP, total: LIST_ROW_CAP + 250 }, level: 'warning',
    }]);
  });

  it('exactly the cap is not a cut, and a shorter list is not even counted', async () => {
    const full = tenantOf(LIST_ROW_CAP);
    await listTenantModels({} as Env, full.db, 7);
    expect(full.queries()).toBe(2);
    const short = tenantOf(LIST_ROW_CAP - 1);
    await listTenantModels({} as Env, short.db, 8);
    expect(short.queries()).toBe(1);
    expect(reported).toEqual([]);
  });

  it('a count that fails is reported and the list still answers', async () => {
    const { db } = tenantOf(LIST_ROW_CAP + 1, () => { throw new Error('db down'); });
    expect(await listTenantModels({} as Env, db, 7)).toHaveLength(LIST_ROW_CAP);
    expect(reported).toHaveLength(1);
    expect(reported[0]!.details).toMatchObject({ operation: 'listLimit', context: { tenantId: 7 } });
  });
});
