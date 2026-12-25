import { describe, expect, it } from 'vitest';
import { buildDatabase } from '../../infrastructure/database/connection';
import type { PurgeStatement } from './boundedPurge';
import { INSIGHTS_SWEPT_TABLES } from './sweptTablesInsights';

const realDb = buildDatabase({ NEON_DATABASE_URL: 'postgresql://user:pw@localhost/db' } as Parameters<typeof buildDatabase>[0]);
const toSQL = (s: PurgeStatement) => (s as unknown as { toSQL(): { sql: string; params: unknown[] } }).toSQL();

const purgeSql = (relation: string) =>
  `delete from "${relation}" where ctid = any(array(select ctid from "${relation}" where "${relation}"."day" < $1 limit $2))`;

describe('Insights daily rollup entries', () => {
  it('regression: each rollup keeps its window, floor and endpoint, and purges by whole UTC day', () => {
    const rollups = INSIGHTS_SWEPT_TABLES.filter((t) => t.relation.endsWith('_daily'));
    expect(rollups.map((t) => t.relation)).toEqual([
      'replay_route_daily', 'replay_breakdown_daily', 'replay_heat_daily', 'replay_vitals_daily', 'replay_issue_daily',
    ]);
    for (const table of rollups) {
      expect(table, table.relation).toMatchObject({ connections: ['transactional'], retentionDays: 400, pressureFloorDays: 90 });
      const q = toSQL(table.purge(realDb, new Date('2026-01-01T17:30:00.000Z')));
      expect(q.sql.replace(/\s+/g, ' '), table.relation).toBe(purgeSql(table.relation));
      expect(q.params, table.relation).toEqual(['2026-01-01', 25_000]);
    }
  });
});
