/**
 * A database double that answers by TABLE: every read of a table gives the rows it was handed for it, whatever the query's shape, so
 * code that asks several tables at once can be tested (`fakeDb` answers in the order it is asked). It keeps which tables were asked
 * and under which conditions. Writes are accepted and change nothing; an update that asks for what it wrote gets the table's rows.
 */
import { getTableName, type SQL, type Table } from 'drizzle-orm';
import { PgDialect } from 'drizzle-orm/pg-core';

const dialect = new PgDialect();

export interface TableDb {
  db: never;
  /** The tables that were read, in order. */
  asked: string[];
  /** The condition each read of this table was asked under, as SQL with its parameters. */
  conditions(table: string): { sql: string; params: unknown[] }[];
}

export function tableDb(rows: Readonly<Record<string, readonly unknown[]>>): TableDb {
  const asked: string[] = [], wheres: { table: string; where: SQL }[] = [];
  const chainOf = (reads: boolean, updates?: Table) => () => {
    let answer: readonly unknown[] = [], name = '';
    const chain: Record<string, unknown> = new Proxy({}, {
      get: (_target, method) => {
        if (method === 'then') return (resolve: (value: unknown) => void) => resolve(answer);
        return (argument: unknown) => {
          if (reads && method === 'from') {
            name = getTableName(argument as Table);
            asked.push(name);
            answer = rows[name] ?? [];
          }
          if (updates && method === 'returning') answer = rows[getTableName(updates)] ?? [];
          if (reads && method === 'where' && argument) wheres.push({ table: name, where: argument as SQL });
          return chain;
        };
      },
    });
    return chain;
  };
  const read = chainOf(true), write = chainOf(false);
  const db = { select: read, selectDistinct: read, insert: write, update: (table: Table) => chainOf(false, table)(), delete: write, execute: async () => ({ rows: [] }) };
  return {
    db: db as never, asked,
    conditions: (table) => wheres.filter((read) => read.table === table).map(({ where }) => dialect.sqlToQuery(where)),
  };
}
