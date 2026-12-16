/**
 * THE listing of a migration track's files, in the order they apply: every `*.sql` in the directory, sorted by FULL filename
 * (lexicographic: `0001_`, `0002_`, … and `0068a_` after `0068_`). One copy, read by the runner (`migrate.mjs`), the sequence
 * guard (`check-migrations.mjs`), the table-adoption scan (`tableAdoption.mjs`) and the api tests' full-schema PGlite harness
 * (`src/test/pgliteSchema.ts`), so what a test applies is what a deploy applies, in the same order.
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
