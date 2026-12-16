/**
 * THE fresh-schema DDL: drizzle-kit's generated SQL turned into the ordered statement
 * list a new database is built from. `bootstrap-db.mjs` applies it to Postgres; the
 * full-schema PGlite test harness (`src/test/pgliteSchema.ts`) applies the same list, so
 * a test database and a bootstrapped one cannot drift apart.
 *
 * The migrations/ directory cannot build a database from nothing: its files are deltas,
 * and the earliest (0001) already assumes tables nothing there creates.
 */
import { splitSqlStatements } from './splitSqlStatements.mjs';
import { orderDdlStatements } from './orderDdlStatements.mjs';

/** The separator drizzle-kit writes between generated statements. */
export const STATEMENT_BREAKPOINT = '--> statement-breakpoint';

/**
 * Resolve double primary keys.
 *
 * A few tables declare both a column-level `.primaryKey()` and a composite
 * `primaryKey({ columns: [...] })`. Postgres accepts only one per table, so the
 * generated DDL is invalid as written. The composite is demoted to UNIQUE,
 * which keeps the uniqueness guarantee the schema is asking for while leaving
 * the surrogate `id` as the key rows are addressed by.
 *
 * This is a real inconsistency between the Drizzle schema and the database it
 * describes, not a quirk of generation. Callers report `demoted` rather than
 * rewrite silently; fixing the schema is what actually retires this step.
 */
export function demoteDoublePrimaryKeys(generated) {
  const demoted = [];
  const ddl = generated
    .replaceAll(STATEMENT_BREAKPOINT, '')
    .replace(/CREATE TABLE "([^"]+)" \(([\s\S]*?)\n\);/g, (whole, table, body) => {
      const hasColumnPk = /^\s*"[^"]+"[^,]*\bPRIMARY KEY\b/m.test(body);
      if (!hasColumnPk) return whole;
      let changed = false;
      const rewritten = body.replace(
        /CONSTRAINT "([^"]+)" PRIMARY KEY\(/g,
        (_, name) => { changed = true; return `CONSTRAINT "${name}" UNIQUE(`; },
      );
      if (!changed) return whole;
      demoted.push(table);
      return `CREATE TABLE "${table}" (${rewritten}\n);`;
    });
  return { ddl, demoted };
}

/** drizzle-kit's generated SQL → the statements to apply, in apply order, plus the tables whose composite key was demoted. */
export function bootstrapDdlStatements(generated) {
  const { ddl, demoted } = demoteDoublePrimaryKeys(generated);
  return { statements: orderDdlStatements(splitSqlStatements(ddl)), demoted };
}
