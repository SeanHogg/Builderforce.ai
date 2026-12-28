import { migrationFiles } from './migrationRules.mjs';
const maintenanceDir = 'api/src/application/maintenance/';
const registryFiles = [
  'sweptTablesLlm.ts', 'sweptTablesAudit.ts', 'sweptTablesPlatformFeeds.ts', 'sweptTablesInsights.ts', 'sweptTablesSync.ts',
].map((f) => maintenanceDir + f);
const boundedFile = 'api/src/application/maintenance/sweptTablesBounded.ts';
const schemaDir = 'api/src/infrastructure/database/schema';
const primaryTuning = 'api/migrations/1104_swept_table_autovacuum.sql';
const operationalTuning = 'api/transactional-migrations/0009_swept_table_autovacuum.sql';


const isSchema = file => file.startsWith(schemaDir + '/') && file.endsWith('.ts') && !file.endsWith('.test.ts');
const tracks = ['api/migrations', 'api/transactional-migrations'];

function swept(texts) {
  const failures = [];

  // --- 1. Parse the registry --------------------------------------------------
  const entries = [];
  for (const registryFile of registryFiles) {
    const registry = texts.get(registryFile);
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
  const bounded = texts.get(boundedFile);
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
  for (const file of [...texts.keys()].filter(isSchema)) {
    const text = texts.get(file);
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
    const text = texts.get(file);
    if (text === undefined) {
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
    for (const file of migrationFiles(texts, dir)) {
      if (file === baseName) continue;
      readTuning('api/' + dir + '/' + file, connection);
    }
  };

  readTuning(primaryTuning, 'primary');
  readTuning(operationalTuning, 'transactional');
  // Later migrations may re-state the tuning for a table they created or renamed.
  // Read in filename order so the LAST statement wins, which is what the database
  // ends up with too.
  readLaterTuning('migrations', primaryTuning, 'primary');
  readLaterTuning('transactional-migrations', operationalTuning, 'transactional');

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
  return failures.map(message => ({ file: boundedFile, line: 1, message }));
}

export const sweptRule = {
  id: 'check:swept-tables', targets: ['api/src', ...tracks], whole: true, scope: 'repo',
  accepts: file => registryFiles.includes(file) || file === boundedFile || isSchema(file)
    || (file.endsWith('.sql') && tracks.some(dir => file.startsWith(dir + '/'))),
  ready: texts => [...registryFiles, boundedFile].every(file => texts.has(file)),
  run: swept,
};
