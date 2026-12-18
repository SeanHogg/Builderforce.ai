#!/usr/bin/env node
/**
 * Tenant-scope ratchet — a query against a tenant-owned table must filter by tenant.
 *
 * 306 of the 374 tables carry `tenant_id`, and the rule "every query against them
 * is scoped to the caller's tenant" is what keeps customers' data apart. It is
 * currently re-typed by hand at ~1,100 sites. An omission does not fail to
 * compile and does not throw — it just returns another tenant's rows. This guard
 * turns that from a review-by-eye invariant into a mechanical one.
 *
 * HOW IT WORKS (the rules live in `lib/tenantScopeRules.mjs`)
 *
 *   1. Parse the schema for every `pgTable` whose column block declares
 *      `tenantId:` — that is the set of tenant-owned tables.
 *   2. Walk each source file for Drizzle statement heads (`db.select(`,
 *      `db.update(`, `db.delete(`, `tx.select(`, …) and extract the WHOLE chained
 *      statement by balancing brackets to its terminator. No line windows: the
 *      unit examined is exactly the statement.
 *   3. If a statement targets a tenant-owned table (`.from(t)`, `.update(t)`,
 *      `.delete(t)`) and its text mentions neither `scopedToTenant` /
 *      `scopedToSegment` nor any `tenantId` / `tenant_id` reference, it is a
 *      violation — unless the table is in GLOBAL_TABLES (a catalogue whose
 *      `tenantId` means publisher), or the statement carries a declared exception.
 *
 * DECLARED EXCEPTIONS (admitted without touching the baseline — the baseline is frozen DEBT):
 *
 *   // tenant-scope: <credential-keyed|parent-verified|system-sweep> — <reason>
 *
 * on a line the statement spans, or the line directly above it. A pragma with an unknown kind or no
 * reason is itself a violation. The existing "DELIBERATELY UNSCOPED" comment (inside the statement, or
 * the doc comment of its function) is recognised the same way.
 *
 * Like the layering guard, this is a RATCHET, not a wall: the ~N statements that
 * violate it today are recorded per-file in `scripts/.tenant-scope-baseline.txt`
 * as `path:count`. A file may not gain violations, and a file that has been
 * cleaned must have its baseline line lowered. The debt is frozen and pays down
 * monotonically.
 *
 * KNOWN LIMITS (deliberate — this is a build guard, not a prover):
 *   - `db.insert(t)` is not checked: an insert supplies tenantId as a VALUE, not
 *     a predicate, and its correctness ("is this the CALLER's tenant?") is not
 *     decidable from syntax.
 *   - A statement that mentions `tenantId` anywhere counts as scoped, so a query
 *     that selects the column without filtering on it passes. That is the price
 *     of a syntactic check; it still catches the query with no tenant reference
 *     at all, which is the failure mode that leaks data.
 *
 * Run via `npm run check:tenant-scope`; wired into `npm test`.
 * `--update` rewrites the baseline (use when paying debt down in bulk).
 */
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { collectSourceFiles } from '../../scripts/lib/collectSourceFiles.mjs';
import { collectSchemaFiles } from './lib/drizzleSchema.mjs';
import { tenantOwnedTables, violationsIn } from './lib/tenantScopeRules.mjs';
import { resolve, relative } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = resolve(fileURLToPath(new URL('.', import.meta.url)));
const srcDir = resolve(here, '../src');
const schemaDir = resolve(srcDir, 'infrastructure/database/schema');
const baselineFile = resolve(here, '.tenant-scope-baseline.txt');

const UPDATE = process.argv.includes('--update');

/**
 * Read every schema source. The definitions live in `database/schema/*.ts` (one
 * file per bounded context) with `database/schema.ts` as the barrel — reading
 * only the barrel would find ZERO tables and the guard would pass vacuously,
 * which is exactly how a security check rots into decoration. Anything under
 * `src/` that declares a `pgTable` counts, so a table declared outside the schema
 * directory is covered too.
 */
const TENANT_TABLES = tenantOwnedTables(collectSchemaFiles(srcDir).map((f) => readFileSync(f, 'utf8')).join('\n'));

if (TENANT_TABLES.size === 0) {
  console.error(
    '❌  Found no tenant-owned tables at all. The schema moved or the parser broke —\n' +
      '    either way this guard would pass vacuously, so it fails instead.\n' +
      `    Expected pgTable declarations with a tenantId column under ${relative(srcDir, schemaDir)}/.`,
  );
  process.exit(1);
}

// ---------------------------------------------------------------------------
// Walk the tree and ratchet
// ---------------------------------------------------------------------------

const collect = (dir) => collectSourceFiles(dir, { match: /\.ts$/ });

/** path -> violation count */
const current = new Map();
/** path -> [{line, tables}] for reporting */
const details = new Map();

for (const file of collect(srcDir)) {
  // Tests build fixtures against fixed ids and are not the shipped call graph.
  if (file.endsWith('.test.ts')) continue;
  const rel = relative(srcDir, file).split('\\').join('/');
  if (rel === 'infrastructure/database/schema.ts' || rel.startsWith('infrastructure/database/schema/')) continue;
  const found = violationsIn(readFileSync(file, 'utf8'), TENANT_TABLES);
  if (found.length > 0) {
    current.set(rel, found.length);
    details.set(rel, found);
  }
}

if (UPDATE) {
  const header =
    '# Unscoped Drizzle statements against tenant-owned tables, as path:count.\n' +
    '# Counts may only go DOWN — see scripts/check-tenant-scope.mjs.\n' +
    '# Regenerate with: node scripts/check-tenant-scope.mjs --update\n';
  const body = [...current.entries()]
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([path, count]) => `${path}:${count}`)
    .join('\n');
  writeFileSync(baselineFile, header + body + '\n', 'utf8');
  const total = [...current.values()].reduce((a, b) => a + b, 0);
  console.log(`Baseline rewritten: ${current.size} file(s), ${total} statement(s).`);
  process.exit(0);
}

const baseline = new Map();
if (existsSync(baselineFile)) {
  for (const raw of readFileSync(baselineFile, 'utf8').split('\n')) {
    const line = raw.trim();
    if (!line || line.startsWith('#')) continue;
    const idx = line.lastIndexOf(':');
    baseline.set(line.slice(0, idx), Number(line.slice(idx + 1)));
  }
}

const regressions = [];
const improvements = [];

for (const [path, count] of current) {
  const allowed = baseline.get(path) ?? 0;
  if (count > allowed) regressions.push({ path, count, allowed });
}
for (const [path, allowed] of baseline) {
  const count = current.get(path) ?? 0;
  if (count < allowed) improvements.push({ path, count, allowed });
}

let failed = false;

if (regressions.length > 0) {
  failed = true;
  console.error(`❌  Unscoped tenant queries added (${regressions.length} file(s)):\n`);
  for (const { path, count, allowed } of regressions) {
    console.error(`   ${path}  ${allowed} → ${count}`);
    for (const { line, tables, badPragma } of details.get(path) ?? []) {
      console.error(
        badPragma
          ? `      line ${line}: \`// tenant-scope:\` pragma needs a kind (credential-keyed | parent-verified | system-sweep) and a reason`
          : `      line ${line}: ${tables.join(', ')}`,
      );
    }
  }
  console.error(
    '\n   Every query against a tenant-owned table must filter by tenant. Use the' +
      '\n   primitive rather than retyping the predicate:' +
      '\n' +
      '\n      import { scopedToTenant } from \'…/infrastructure/database/tenantScope\';' +
      '\n      .where(scopedToTenant(tasks, tenantId, eq(tasks.id, id)))' +
      '\n' +
      '\n   (Use scopedToSegment for the segmented tier.) A query that cannot be tenant-scoped by' +
      '\n   construction says so: `// tenant-scope: <credential-keyed|parent-verified|system-sweep> — <reason>`.' +
      '\n   The baseline in scripts/.tenant-scope-baseline.txt is frozen debt — it may only shrink.\n',
  );
}

if (improvements.length > 0) {
  failed = true;
  console.error(`✅→❌  ${improvements.length} file(s) improved — lower their baseline so the ratchet holds:\n`);
  for (const { path, count, allowed } of improvements) {
    console.error(`   ${path}  ${allowed} → ${count}${count === 0 ? '  (remove the line)' : ''}`);
  }
  console.error('\n   Run: node scripts/check-tenant-scope.mjs --update\n');
}

if (failed) process.exit(1);

const total = [...current.values()].reduce((a, b) => a + b, 0);
console.log(
  `✅  Tenant-scope ratchet OK — ${TENANT_TABLES.size} tenant-owned tables; ` +
    `${total} known unscoped statement(s) across ${current.size} file(s); 0 new.`,
);
