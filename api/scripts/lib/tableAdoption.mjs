/**
 * The ONE answer to "how many consolidated tables are actually in use?"
 *
 * PRD 20 created 244 tables in migrations 0418–0433. Counting them is easy and
 * almost meaningless: a `CREATE TABLE` is a claim, not a feature. The number that
 * matters is how many of them something READS OR WRITES — because PRD 20's method
 * is schema-first, and schema-first has exactly one failure mode: a schema that
 * ships and a code path that never arrives.
 *
 * That question was answered once by an ad-hoc script, which is the wrong place
 * for it: an ad-hoc script answers on the day you run it. This module is the
 * measurement, shared by the ratchet (`check-table-adoption.mjs`, which makes the
 * cold list shrink-only) and by the contract test (`tableAdoption.test.ts`, which
 * pins the surfaces that must stay live). Two consumers, one definition of "live",
 * so the guard and the test can never disagree about the number.
 *
 * Lexical, like every other guard here — these run in CI before anything is built.
 */
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { collectSchemaFiles } from './drizzleSchema.mjs';
import { migrationFiles } from './migrationFiles.mjs';
import { adoption, createdTables, tableExports } from './adoption.mjs';
export { CONSOLIDATION_FROM_PREFIX } from './adoption.mjs';

export function collectCreatedTables(dir) {
  return createdTables(migrationFiles(dir), file => readFileSync(resolve(dir, file), 'utf8'));
}

export function collectTableExports(dir) {
  return tableExports(collectSchemaFiles(dir), file => readFileSync(file, 'utf8'));
}

export function analyseTableAdoption({ srcDir, migrationsDir, schemaDir }) {
  const root = resolve(srcDir, '..');
  const files = collectSchemaFiles(srcDir).filter(file => !file.startsWith(resolve(schemaDir)))
    .map(file => file.slice(root.length + 1).replaceAll('\\', '/'));
  return adoption(collectCreatedTables(migrationsDir), collectTableExports(schemaDir), files,
    file => readFileSync(resolve(root, file), 'utf8'));
}
