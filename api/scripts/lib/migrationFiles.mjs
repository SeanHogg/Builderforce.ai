/**
 * THE listing of a migration track's files, in the order they apply: every `*.sql` in the directory, sorted by FULL filename
 * (lexicographic: `0001_`, `0002_`, … and `0068a_` after `0068_`). One copy, read by the runner (`migrate.mjs`), the bootstrap
 * (`bootstrap-db.mjs`), the sequence guard (`check-migrations.mjs`), the schema guards (`check-schema-drift.mjs`,
 * `check-conflict-targets.mjs`, `check-swept-tables.mjs`), the table-adoption scan (`tableAdoption.mjs`) and the consolidation
 * generator (`gen-consolidation-migration.mjs`) and the migration-only foreign keys (`migrationOnlyForeignKeys.mjs`, which the
 * bootstrap and the api tests' full-schema PGlite harness append), so every script sees the files a deploy applies, in the
 * same order. (That harness builds its TABLES from the Drizzle schema; only those foreign keys come from here.)
 *
 * Node-only (it reads the directory); kept out of `migrationTracks.mjs`, which the Worker bundles.
 */
import { readdirSync } from 'node:fs';

/** The `.sql` file names of `dir`, in apply order. A directory that does not exist throws, as `readdirSync` does. */
export function migrationFiles(dir) {
  return readdirSync(dir)
    .filter((f) => f.endsWith('.sql'))
    .sort();
}
