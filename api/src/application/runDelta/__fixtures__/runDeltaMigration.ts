import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { pgliteCompatibleSql } from '../../../test/pgliteCompatibleSql';

const migration = (file: string): string =>
  readFileSync(fileURLToPath(new URL(`../../../../migrations/${file}`, import.meta.url).href), 'utf8');

/**
 * The run-delta tables as the migrations write them, for the PGlite tests: 1344 through the one shared PGlite rewrite
 * (`pgliteCompatibleSql`: no pgvector, so `vector(1024)` reads as `text` and its HNSW index is left out), plus the one
 * `run_delta_findings` column 1371 added and the two `run_deltas` columns 1421 added (`standards`, `duplication`) — the
 * writer's INSERT names every column of the table, so a test database without them would refuse the row.
 */
export const RUN_DELTA_MIGRATION_SQL: string = [
  pgliteCompatibleSql(migration('1344_run_deltas.sql')),
  migration('1371_embedding_fingerprint_expand.sql').match(/ALTER\s+TABLE\s+run_delta_findings[^;]*;/i)?.[0] ?? '',
  pgliteCompatibleSql(migration('1421_run_delta_standards_duplication.sql')),
].join('\n');
