#!/usr/bin/env node
/**
 * Fresh-database bootstrap.
 *
 * This is NOT a migration, and deliberately does not live in migrations/.
 *
 * The 509 files in migrations/ are the historical record of an existing
 * database: they are deltas, and the earliest of them (0001_add_missing_columns)
 * already assumes tables nothing in that directory creates. Applying them to an
 * empty database therefore fails immediately — there is no 0000 baseline, and
 * adding one would break `pnpm deploy`, which runs db:migrate against
 * production, where a new 0000 would read as pending and re-CREATE every table.
 *
 * So a new database is materialised from the Drizzle schema instead — the
 * actual source of truth — and its ledger is then backfilled so the runner
 * treats the existing migrations as already applied, which by construction they
 * are: the schema they add up to is the schema we just created. That covers the
 * primary track and every sibling track (transactional, apps) whose database URL
 * is the same as the primary's; a sibling in a separate database keeps its migrations pending.
 *
 *   pnpm db:bootstrap
 *
 * Refuses to touch a database that already has tables. Use --force only on a
 * database you are willing to lose.
 */

import { readFileSync, readdirSync, mkdtempSync, rmSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { spawn } from 'node:child_process';
import { neon, neonConfig } from '@neondatabase/serverless';
import { splitSqlStatements } from './lib/splitSqlStatements.mjs';
import { loadDotEnv } from './lib/loadDotEnv.mjs';
import { bootstrapDecision } from './lib/bootstrapDecision.mjs';
import { orderDdlStatements } from './lib/orderDdlStatements.mjs';
import { MIGRATION_TRACKS } from './lib/migrationTracks.mjs';
import { tracksBuiltByBootstrap, assertNoLedgerNameCollisions } from './lib/bootstrapLedgerTracks.mjs';

// Async spawn, not execFileSync: the in-browser WebContainer can only block on a
// child process when the host is cross-origin isolated, and works everywhere with this.
// The child's output is forwarded live (generation takes a while; silence looks like a hang).
// stdin is 'ignore': drizzle-kit loads an interactive prompt library that would otherwise
// wait on an open stdin pipe.
function runLive(command, args, options) {
  return new Promise((resolve, reject) => {
    const child = spawn(command, args, { ...options, stdio: ['ignore', 'pipe', 'pipe'] });
    child.stdout.on('data', (chunk) => process.stdout.write(chunk));
    child.stderr.on('data', (chunk) => process.stderr.write(chunk));
    child.on('error', reject);
    child.on('close', (code, signal) => {
      if (code === 0) return resolve();
      reject(Object.assign(new Error(`${command} exited with ${signal ? `signal ${signal}` : `code ${code}`}`), { code, status: code, signal }));
    });
  });
}
const here = dirname(fileURLToPath(import.meta.url));
const apiRoot = join(here, '..');

loadDotEnv(join(apiRoot, '.env'));

const force = process.argv.includes('--force');
// --if-empty: a populated database is not an error, just nothing to bootstrap.
const ifEmpty = process.argv.includes('--if-empty');

const NEON_DATABASE_URL = process.env['NEON_DATABASE_URL'];
if (!NEON_DATABASE_URL) {
  console.error('❌  NEON_DATABASE_URL not set.');
  console.error('   Create api/.env with: NEON_DATABASE_URL=postgresql://...');
  process.exit(1);
}

// Local development reaches Postgres through a proxy that speaks Neon's HTTP
// SQL protocol (see docker-compose.yml). Without this the driver derives its
// endpoint from the connection host and never reaches the container.
if (process.env['NEON_FETCH_ENDPOINT']?.trim()) {
  neonConfig.fetchEndpoint = process.env['NEON_FETCH_ENDPOINT'].trim();
}

const sql = neon(NEON_DATABASE_URL);

// ---------------------------------------------------------------------------
// Refuse to run against a database that already has content
// ---------------------------------------------------------------------------

const [{ count: existingTables }] = await sql(`
  SELECT COUNT(*)::int AS count
    FROM information_schema.tables
   WHERE table_schema = 'public'
     AND table_type   = 'BASE TABLE'
`);

const decision = bootstrapDecision(existingTables, { force, ifEmpty });

if (decision === 'skip') {
  console.log(`ℹ️  database already has ${existingTables} table(s) — bootstrap skipped`);
  process.exit(0);
}
if (decision === 'refuse') {
  console.error(`❌  Refusing to bootstrap: 'public' already has ${existingTables} table(s).`);
  console.error('   This command builds a database from nothing. For an existing');
  console.error('   database you want `pnpm db:migrate`.');
  console.error('   If you really mean to rebuild it, drop the schema first, or pass --force.');
  process.exit(1);
}
if (existingTables > 0) {
  console.log(`⚠️   --force: bootstrapping over ${existingTables} existing table(s).`);
}

// ---------------------------------------------------------------------------
// Generate the schema DDL from the Drizzle schema
//
// drizzle-kit is a devDependency, so the LOCAL binary is run — one fetched by
// `npx drizzle-kit@version` resolves drizzle-orm from the npx cache instead of
// from here and dies with "Please install latest version of drizzle-orm".
// It is launched as `node <bin>` rather than through npx: that needs no
// npx.cmd/shell handling on Windows and no npx shim in the in-browser runtime.
// The package's "exports" does not expose bin.cjs, so its directory is found via
// the package entry and the file named by its package.json "bin".
//
// Every flag is passed explicitly so drizzle-kit never reads drizzle.config.ts,
// whose `import { defineConfig } from 'drizzle-kit'` is its own resolution trap.
// ---------------------------------------------------------------------------

const drizzleKitDir = dirname(createRequire(import.meta.url).resolve('drizzle-kit'));
const drizzleKitPkg = JSON.parse(readFileSync(join(drizzleKitDir, 'package.json'), 'utf8'));
const drizzleKitBin = join(drizzleKitDir, typeof drizzleKitPkg.bin === 'string' ? drizzleKitPkg.bin : drizzleKitPkg.bin['drizzle-kit']);
// The output directory is inside the api directory, not tmpdir(): the in-browser WebContainer
// ships no /tmp, and a service may only see and write under its own root, so a /tmp directory
// made here is invisible to the drizzle-kit child that fills it and to this process reading it back.
const outDir = mkdtempSync(join(apiRoot, '.bf-baseline-'));
let generated;

try {
  console.log('⏳  Generating schema from src/infrastructure/database/schema.ts…');
  try {
    await runLive(
      process.execPath,
      [
        drizzleKitBin, 'generate',
        `--out=${outDir}`,
        '--dialect=postgresql',
        '--schema=./src/infrastructure/database/schema.ts',
      ],
      // drizzle-kit reports its failures on stdout; both streams are forwarded as they arrive.
      { cwd: apiRoot },
    );
  } catch (error) {
    console.error('❌  drizzle-kit generate failed:');
    console.error(`   message: ${error.message}`);
    console.error(`   code: ${error.code ?? '-'}  status: ${error.status ?? '-'}  signal: ${error.signal ?? '-'}`);
    process.exit(1);
  }

  const sqlFile = readdirSync(outDir).find((f) => f.endsWith('.sql'));
  if (!sqlFile) throw new Error('drizzle-kit produced no .sql file');
  generated = readFileSync(join(outDir, sqlFile), 'utf8');
} finally {
  rmSync(outDir, { recursive: true, force: true });
}

// ---------------------------------------------------------------------------
// Resolve double primary keys
//
// A few tables declare both a column-level `.primaryKey()` and a composite
// `primaryKey({ columns: [...] })`. Postgres accepts only one per table, so the
// generated DDL is invalid as written. The composite is demoted to UNIQUE,
// which keeps the uniqueness guarantee the schema is asking for while leaving
// the surrogate `id` as the key rows are addressed by.
//
// This is a real inconsistency between the Drizzle schema and the database it
// describes, not a quirk of generation — hence the warning rather than a silent
// rewrite. Fixing the schema is what actually retires this block.
// ---------------------------------------------------------------------------

const demoted = [];
const ddl = generated
  .replace(/--> statement-breakpoint/g, '')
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

if (demoted.length) {
  console.log(`⚠️   ${demoted.length} table(s) declare two primary keys; composite demoted to UNIQUE:`);
  for (const t of demoted) console.log(`      ${t}`);
  console.log('    Fix these in src/infrastructure/database/schema/ — the schema and the');
  console.log('    database it describes have drifted.');
}

// ---------------------------------------------------------------------------
// Apply
//
// Statements go in batches, each one a single transaction (`sql.transaction`, the same
// call migrate.mjs uses): one HTTP round trip per statement costs hundreds of
// milliseconds against the in-browser database and turns a 3,000-statement schema
// into a twenty-minute run. A batch is small enough to be a reasonable request,
// and atomic, so a failure rolls its batch back; the batch is then replayed one
// statement at a time to name the exact statement at fault. Earlier batches stay
// applied, so a failure still leaves a partial schema — acceptable because this
// only ever runs against a database that was empty when it started, so the
// recovery is to drop the schema and run it again.
// ---------------------------------------------------------------------------

// The generated DDL declares vector(n) columns but never the extension that defines the type;
// on the historical path that is migration 1134, which a bootstrap skips (the ledger is backfilled).
await sql('CREATE EXTENSION IF NOT EXISTS vector');

const statements = orderDdlStatements(splitSqlStatements(ddl));
const BATCH_SIZE = 100;
console.log(`⏳  Applying ${statements.length} statements…`);

function failStatement(index, error) {
  console.error(`\n❌  Statement ${index + 1}/${statements.length} failed:`);
  console.error(statements[index].slice(0, 500));
  console.error(`\n   ${error.message}`);
  console.error('\n   The schema is now partially built. Drop it and re-run:');
  console.error('   DROP SCHEMA public CASCADE; CREATE SCHEMA public;');
  process.exit(1);
}

for (let start = 0; start < statements.length; start += BATCH_SIZE) {
  const batch = statements.slice(start, start + BATCH_SIZE);
  try {
    await sql.transaction(batch.map((statement) => sql(statement)));
  } catch (batchError) {
    // The batch rolled back as a whole: replay it to find the statement that fails on its own.
    for (let i = 0; i < batch.length; i++) {
      try {
        await sql(batch[i]);
      } catch (error) {
        failStatement(start + i, error);
      }
    }
    // Every statement passed alone, so the batch failure was the transaction itself.
    failStatement(start, batchError);
  }
  console.log(`    ${Math.min(start + BATCH_SIZE, statements.length)}/${statements.length}`);
}

// ---------------------------------------------------------------------------
// Backfill the ledger
//
// The schema just created already includes everything migrations/ adds up to,
// so every one of those files is recorded as applied. Skipping this would leave
// the next `db:migrate` trying to apply 0001 to a database that is already at
// head — which fails, because these are deltas, not idempotent scripts.
//
// The same holds for every sibling track (transactional-migrations/, ...) whose
// connection URL equals the primary's: locally one database serves several tracks,
// so those deltas are already in the schema too (see lib/bootstrapLedgerTracks.mjs).
// A sibling with a different URL is a separate database this script did not build;
// its migrations are left to run. All tracks share one `_migrations(name)` table.
// ---------------------------------------------------------------------------

await sql(`
  CREATE TABLE IF NOT EXISTS _migrations (
    name       TEXT        PRIMARY KEY,
    applied_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
  )
`);

const trackFiles = tracksBuiltByBootstrap(MIGRATION_TRACKS, process.env).map((track) => ({
  track,
  files: readdirSync(join(apiRoot, track.dir))
    .filter((f) => f.endsWith('.sql'))
    .sort(),
}));
assertNoLedgerNameCollisions(trackFiles);
const files = trackFiles.flatMap(({ files: trackNames }) => trackNames);

// One request and one durable flush per batch instead of per file.
for (let start = 0; start < files.length; start += BATCH_SIZE) {
  const chunk = files.slice(start, start + BATCH_SIZE);
  await sql.transaction(chunk.map((file) => sql('INSERT INTO _migrations (name) VALUES ($1) ON CONFLICT (name) DO NOTHING', [file])));
}

const recorded = trackFiles.map(({ track, files: trackNames }) => `${track.name}: ${trackNames.length}`).join(', ');
console.log(`✅  Bootstrapped: ${statements.length} statements, ${files.length} migration(s) recorded (${recorded}).`);
console.log('    Run `pnpm db:migrate` to confirm it reports the database up to date.');
