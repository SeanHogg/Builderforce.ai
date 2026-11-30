import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const migration = (file: string): string =>
  readFileSync(fileURLToPath(new URL(`../../../../migrations/${file}`, import.meta.url).href), 'utf8');

/**
 * The run-delta tables as the migrations write them, for the PGlite tests: 1344 (PGlite ships no pgvector, so
 * `vector(1024)` reads as `text` and its HNSW index is left out) plus the one `run_delta_findings` column 1371
 * added — the writer's INSERT names every column of the table, so a test database without it would refuse the row.
 */
export const RUN_DELTA_MIGRATION_SQL: string = [
  migration('1344_run_deltas.sql')
    .replace(/vector\(1024\)/g, 'text')
    .replace(/CREATE INDEX IF NOT EXISTS run_delta_findings_embedding_hnsw[\s\S]*?;/, ''),
  migration('1371_embedding_fingerprint_expand.sql').match(/ALTER\s+TABLE\s+run_delta_findings[^;]*;/i)?.[0] ?? '',
].join('\n');
