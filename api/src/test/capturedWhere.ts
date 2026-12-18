/**
 * A drizzle `Db` double for tenant-predicate regressions: every builder call chains,
 * `.where(x)` records the rendered SQL + params, and awaiting the chain yields `rows`.
 * Lets a test assert that a statement carries `tenant_id = <caller's tenant>` without a
 * database.
 */
import type { SQL } from 'drizzle-orm';
import { PgDialect } from 'drizzle-orm/pg-core';

const dialect = new PgDialect();

export interface CapturedWhere { sql: string; params: unknown[] }

export function capturingDb(rows: unknown[] = []): { db: never; wheres: CapturedWhere[] } {
  const wheres: CapturedWhere[] = [];
  const chain: unknown = new Proxy(function () { /* callable target */ }, {
    get(_t, prop) {
      if (prop === 'then') return (resolve: (v: unknown) => unknown) => resolve(rows);
      if (prop === 'where') {
        return (cond: SQL) => {
          const q = dialect.sqlToQuery(cond);
          wheres.push({ sql: q.sql, params: q.params });
          return chain;
        };
      }
      return () => chain;
    },
    apply: () => chain,
  });
  return { db: chain as never, wheres };
}

/** True when the rendered WHERE filters `<table>.tenant_id` and binds `tenantId`. */
export function filtersTenant(w: CapturedWhere, table: string, tenantId: number): boolean {
  return w.sql.includes(`"${table}"."tenant_id" =`) && w.params.includes(tenantId);
}
