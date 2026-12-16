#!/usr/bin/env node
/**
 * Swept-table maintenance guard.
 *
 * `application/maintenance/sweptTables.ts` is the ONE declaration of the platform's
 * unbounded log tables, and three things have to stay in step with it or the storage
 * policy silently develops a hole:
 *
 *   1. Every declared `relation` must be a REAL table — the name is what `VACUUM` and
 *      `pg_class` are given as a literal, so a typo does not fail a type-check, it
 *      fails at 03:00 in a best-effort catch nobody reads.
 *   2. Every declared relation must carry the per-table autovacuum tuning — applied
 *      by migrations/1104 (primary) or transactional-migrations/0009 (operational),
 *      or by any LATER migration on the same endpoint. Without it a new high-write
 *      feed inherits the 0.2 default that produced the 593 MB `manager_actions`
 *      relation in the first place.
 *
 *      The later migrations are read because of the case that broke this guard:
 *      a swept table gets RENAMED (1109's `demo_events` -> `visitor_events`).
 *      Postgres carries the storage parameters through a rename, so the live
 *      database is correct — but 1104 still names the old table, and it cannot be
 *      edited to name the new one, because on a fresh database 1104 runs BEFORE
 *      the rename and would fail on a table that does not exist yet. So the
 *      re-statement belongs in the migration that did the rename, and this guard
 *      has to look there.
 *   3. The declared `connection` must match which of the two migrations tuned it —
 *      the endpoints are separate databases and a mismatch means the purge and the
 *      vacuum are talking to different servers.
 *
 * Run via `npm run check:swept-tables` and wired into `npm test`.
 */
import { readFileSync, readdirSync } from 'node:fs';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { isNonTestTs } from '../../scripts/lib/collectSourceFiles.mjs';
import { migrationFiles } from './lib/migrationFiles.mjs';

const here = resolve(fileURLToPath(new URL('.', import.meta.url)));
const maintenanceDir = resolve(here, '../src/application/maintenance');
// The registry is declared across one module per concern; sweptTables.ts only concatenates them.
const registryFiles = [
  'sweptTablesLlm.ts', 'sweptTablesAudit.ts', 'sweptTablesPlatformFeeds.ts', 'sweptTablesInsights.ts', 'sweptTablesSync.ts',
].map((f) => resolve(maintenanceDir, f));
const boundedFile = resolve(here, '../src/application/maintenance/sweptTablesBounded.ts');
const schemaDir = resolve(here, '../src/infrastructure/database/schema');
const primaryTuning = resolve(here, '../migrations/1104_swept_table_autovacuum.sql');
const operationalTuning = resolve(here, '../transactional-migrations/0009_swept_table_autovacuum.sql');

const failures = [];

// --- 1. Parse the registry --------------------------------------------------
const entries = [];
for (const registryFile of registryFiles) {
  const registry = readFileSync(registryFile, 'utf8');
  for (const match of registry.matchAll(/relation:\s*'([a-z0-9_]+)',\s*\n\s*connections:\s*\[([^\]]*)\]/g)) {
    const connections = [...match[2].matchAll(/'(primary|transactional)'/g)].map((m) => m[1]);
    if (connections.length === 0) {
      failures.push(`SWEPT_TABLES entry '${match[1]}' declares no connections — it would never be purged or vacuumed.`);
      continue;
    }
    entries.push({ relation: match[1], connections });
  }
}
if (entries.length === 0) {
  failures.push(`Could not parse any SWEPT_TABLES entries out of ${registryFiles.join(', ')} — has the shape changed?`);
}
// sweptTablesBounded.ts spreads into SWEPT_TABLES but writes connections as the CORE / BOTH
// constants (CORE = ['primary'], BOTH = ['transactional', 'primary']), so it needs its own parse.
// OPERATIONAL = ['transactional'] — the operational-endpoint entries were not parsed before, so their
// tuning went unchecked; they are held to the same rule as every other entry now.
const boundedConnections = { CORE: ['primary'], BOTH: ['primary', 'transactional'], OPERATIONAL: ['transactional'] };
const bounded = readFileSync(boundedFile, 'utf8');
let boundedCount = 0;
for (const match of bounded.matchAll(/relation:\s*'([a-z0-9_]+)',\s*connections:\s*(CORE|BOTH|OPERATIONAL)/g)) {
  entries.push({ relation: match[1], connections: boundedConnections[match[2]] });
  boundedCount += 1;
}
if (boundedCount === 0) {
  failures.push(`Could not parse any entries out of ${boundedFile} — has the shape changed?`);
}

// --- 2. Every relation is a real pgTable ------------------------------------
const declaredTables = new Set();
for (const file of readdirSync(schemaDir).filter(isNonTestTs)) {
  const text = readFileSync(resolve(schemaDir, file), 'utf8');
  for (const match of text.matchAll(/pgTable\(\s*'([a-z0-9_]+)'/g)) declaredTables.add(match[1]);
}
for (const entry of entries) {
  if (!declaredTables.has(entry.relation)) {
    failures.push(`SWEPT_TABLES declares '${entry.relation}', which is not a pgTable in src/infrastructure/database/schema.`);
  }
}

// --- 3. Every relation is tuned, on the matching endpoint -------------------
const tunedBy = new Map(); // relation -> Set of endpoints it is tuned on
const readTuning = (file, connection) => {
  let text;
  try {
    text = readFileSync(file, 'utf8');
  } catch {
    failures.push(`Missing autovacuum tuning migration: ${file}`);
    return;
  }
  for (const match of text.matchAll(/ALTER TABLE\s+(?:IF EXISTS\s+)?([a-z0-9_]+)\s+SET\s*\(([^)]*)\)/gi)) {
    const [, relation, params] = match;
    if (!/autovacuum_vacuum_scale_factor/i.test(params)) continue;
    if (!tunedBy.has(relation)) tunedBy.set(relation, new Set());
    tunedBy.get(relation).add(connection);
  }
};
/** Every other .sql on one endpoint, in filename order, after its base tuning file. */
const readLaterTuning = (dir, baseFile, connection) => {
  const baseName = baseFile.split(/[\\/]/).pop();
  for (const file of migrationFiles(dir)) {
    if (file === baseName) continue;
    readTuning(resolve(dir, file), connection);
  }
};

readTuning(primaryTuning, 'primary');
readTuning(operationalTuning, 'transactional');
// Later migrations may re-state the tuning for a table they created or renamed.
// Read in filename order so the LAST statement wins, which is what the database
// ends up with too.
readLaterTuning(resolve(here, '../migrations'), primaryTuning, 'primary');
readLaterTuning(resolve(here, '../transactional-migrations'), operationalTuning, 'transactional');

for (const entry of entries) {
  const tuned = tunedBy.get(entry.relation) ?? new Set();
  // Checked PER ENDPOINT, not once per relation: a table swept on both databases has to
  // carry the tuning on both, and a single-endpoint check would pass on the strength of
  // the other one's migration while the second copy silently kept the 0.2 default.
  for (const connection of entry.connections) {
    if (tuned.has(connection)) continue;
    failures.push(
      `'${entry.relation}' is retention-swept on the ${connection} endpoint but has no `
      + 'autovacuum_vacuum_scale_factor override there. Add an ALTER TABLE ... SET (...) to '
      + `${connection === 'primary' ? 'migrations/' : 'transactional-migrations/'}`
      + `${connection === 'primary' ? '1104_swept_table_autovacuum.sql' : '0009_swept_table_autovacuum.sql'}, `
      + 'or to the migration that creates or renames it.',
    );
  }
}

// --- Report -----------------------------------------------------------------
if (failures.length > 0) {
  console.error('❌ check:swept-tables');
  for (const failure of failures) console.error(`   • ${failure}`);
  process.exit(1);
}
console.log(`✅ check:swept-tables — ${entries.length} log tables declared, all tuned on their own endpoint.`);
