/**
 * What a statement costs Postgres, from `EXPLAIN ANALYZE` on PGlite: the rows its scans read (kept or
 * filtered out) and the indexes they used. For tests that show how a read grows with its table.
 */
import type { PGlite } from '@electric-sql/pglite';

export interface SentQuery {
  text: string;
  params: unknown[];
}

export interface PlanCost {
  rowsRead: number;
  indexes: string[];
}

interface Node {
  'Node Type': string;
  'Index Name'?: string;
  'Actual Rows': number;
  'Actual Loops': number;
  'Rows Removed by Filter'?: number;
  Plans?: Node[];
}

export async function planCost(pg: PGlite, { text, params }: SentQuery): Promise<PlanCost> {
  const { rows } = await pg.query<{ 'QUERY PLAN': [{ Plan: Node }] }>(`EXPLAIN (ANALYZE, FORMAT JSON) ${text}`, params);
  const cost: PlanCost = { rowsRead: 0, indexes: [] };
  const pending = [rows[0]!['QUERY PLAN'][0].Plan];
  for (let node = pending.pop(); node; node = pending.pop()) {
    if (node['Index Name']) cost.indexes.push(node['Index Name']);
    // A bitmap index scan's rows are the ones its heap scan reads, so they are counted once, there.
    if (node['Node Type'].endsWith('Scan') && node['Node Type'] !== 'Bitmap Index Scan') {
      cost.rowsRead += (node['Actual Rows'] + (node['Rows Removed by Filter'] ?? 0)) * node['Actual Loops'];
    }
    pending.push(...(node.Plans ?? []));
  }
  return cost;
}
