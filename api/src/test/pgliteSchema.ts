/**
 * THE full-schema PGlite database for tests that need the whole API schema (the cloud
 * pipeline bench). Its PGlite rewrite is THE shared one (`./pgliteCompatibleSql`).
 *
 * WHICH SCHEMA. A new database is built from the Drizzle schema, not from migrations/:
 * those files are deltas whose earliest (0001) already assumes tables nothing there
 * creates, so they cannot be replayed onto an empty database. `bootstrap-db.mjs`
 * therefore materialises the Drizzle schema, and this harness applies the SAME statement
 * list (`scripts/lib/bootstrapDdl.mjs`): drizzle-kit's generator (the `drizzle-kit/api`
 * entry, which emits the statements `drizzle-kit generate` writes), the same double-key
 * demotion and the same foreign-keys-last order. It is not a second runner. The schema
 * holds every track's tables (primary, transactional, apps), as one local database does.
 *
 * COST. Applying ~3,200 statements takes tens of seconds, so it happens once per process:
 * `fullSchemaDatabase()` caches the applied database in a module-level promise. Callers
 * share it and isolate their rows by tenant (or truncate what they wrote).
 */
import { PGlite } from '@electric-sql/pglite';
import { drizzle } from 'drizzle-orm/pglite';
import { resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import drizzleConfig from '../../drizzle.config';
import { bootstrapDdlStatements, STATEMENT_BREAKPOINT } from '../../scripts/lib/bootstrapDdl.mjs';
import { migrationOnlyForeignKeyStatements } from '../../scripts/lib/migrationOnlyForeignKeys.mjs';
import type { Db } from '../infrastructure/database/connection';
import { pgliteCompatibleSql } from './pgliteCompatibleSql';
import { errorMessageOf } from '../domain/shared/errors';

/** The api package root: the directory `drizzle.config.ts`'s relative schema paths are read against. */
const API_ROOT = fileURLToPath(new URL('../../', import.meta.url).href);

/** The schema files `drizzle.config.ts` lists (one path or several), as drizzle-kit reads them: relative to the api root. */
export function configuredSchemaFiles(config: { schema?: string | string[] } = drizzleConfig): string[] {
  const listed = config.schema === undefined ? [] : Array.isArray(config.schema) ? config.schema : [config.schema];
  if (listed.length === 0) throw new Error('drizzle.config.ts lists no schema: the full-schema harness has nothing to build');
  return listed.map((file) => resolve(API_ROOT, file));
}

/**
 * Every table, enum and relation the configured schema files export, as ONE schema object: the same list drizzle-kit (and so
 * bootstrap-db and `drizzle-kit generate`) reads, never a second hand-kept import of it.
 */
export async function configuredSchema(files: readonly string[] = configuredSchemaFiles()): Promise<Record<string, unknown>> {
  const modules = await Promise.all(files.map((file) => import(/* @vite-ignore */ pathToFileURL(file).href) as Promise<Record<string, unknown>>));
  return Object.assign({}, ...modules);
}

/** The fresh-schema statements, exactly as bootstrap-db applies them, made PGlite-compatible. Empty ones are dropped. */
export async function fullSchemaStatements(): Promise<string[]> {
  const { generateDrizzleJson, generateMigration } = await import('drizzle-kit/api');
  const generated = await generateMigration(generateDrizzleJson({}), generateDrizzleJson(await configuredSchema()));
  const { statements } = bootstrapDdlStatements(generated.join(`\n${STATEMENT_BREAKPOINT}\n`));
  // Every foreign key the migrations leave live that Drizzle does not declare, last — exactly as bootstrap-db appends them.
  const migrationOnly = migrationOnlyForeignKeyStatements(statements, API_ROOT);
  return [...statements, ...migrationOnly.statements].map(pgliteCompatibleSql).filter((s) => s.trim().length > 0);
}

/**
 * Apply `statements` to `pg`. Everything goes in one exec (the fast path). If that fails, the
 * statements are replayed one at a time on a fresh database so the error names the exact
 * statement: an unhandled incompatibility throws, it is never skipped.
 */
export async function applyStatements(pg: PGlite, statements: readonly string[]): Promise<void> {
  try {
    await pg.exec(statements.join(';\n'));
    return;
  } catch (batchError) {
    const probe = new PGlite();
    try {
      for (const [index, statement] of statements.entries()) {
        try {
          await probe.exec(statement);
        } catch (error) {
          throw new Error(
            `full-schema statement ${index + 1}/${statements.length} failed on PGlite: ${errorMessageOf(error)}\n${statement.slice(0, 500)}`,
          );
        }
      }
    } finally {
      await probe.close();
    }
    throw new Error(`full-schema apply failed on PGlite, but every statement applies alone: ${errorMessageOf(batchError)}`);
  }
}

export interface FullSchemaDatabase {
  readonly pg: PGlite;
  readonly db: Db;
}

let applied: Promise<FullSchemaDatabase> | undefined;

/** The full API schema on PGlite, built once per process and shared. A failed build is not cached, so the next caller sees the error again. */
export function fullSchemaDatabase(): Promise<FullSchemaDatabase> {
  applied ??= (async () => {
    const pg = new PGlite();
    const [statements, schema] = await Promise.all([fullSchemaStatements(), configuredSchema()]);
    await applyStatements(pg, statements);
    return { pg, db: drizzle(pg, { schema }) as unknown as Db };
  })().catch((error: unknown) => {
    applied = undefined;
    throw error;
  });
  return applied;
}
