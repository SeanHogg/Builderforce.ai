/**
 * Unvalidated-body guard — a per-file ratchet over raw `c.req.json` reads.
 *
 * `c.req.json<T>()` is a type assertion: the `<T>` is a promise the caller makes
 * to itself and the request never has to keep. 750 of them across 159 route files
 * meant a body shaped wrong reached the handler's own code and died as a 500 —
 * reported as a defect — when it was a 400. `presentation/routes/requestBody.ts`
 * (`parseBody`, `parseQuery`) is the one validated read.
 *
 * It is a RATCHET, exactly like `scripts/check-silent-catches.mjs`: each file's
 * count of raw reads is recorded in `.unvalidated-bodies-baseline.json`; the guard
 * fails when a count RISES, and equally when it FALLS without the baseline being
 * lowered. Every site was migrated on 2026-09-12, so the baseline is now `{}` and
 * ANY raw read anywhere under `src/` fails the build.
 *
 *   node scripts/check-unvalidated-bodies.mjs            # CI / `npm test`
 *   node scripts/check-unvalidated-bodies.mjs --update   # after migrating sites
 *
 * `--update` refuses to RAISE a count. A new raw read is a code change to argue
 * about in review, never a baseline edit.
 *
 * A "raw read" is any call `<expr>.req.json(...)` anywhere under `src/` that is
 * not lexically inside a `parseBody(...)` call. The scan covers all of `src/`,
 * not just `src/presentation`: the `/api/v1` canvas/webhook/widget/extension
 * routers once lived in `application/publicApi` and read Hono contexts there (they
 * now live in `presentation/routes`), and a guard scoped to one layer is a guard a
 * new site walks around by living in another. The scan is an AST walk
 * (oxc, through the repo's shared `scripts/lib/oxcParse.mjs`), so a
 * `c.req.json` inside a string or comment is not a read.
 */
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { collectModuleSources, isCheckedTsSource, toPosix } from '../../scripts/lib/moduleImports.mjs';
import { loadParser, walk } from '../../scripts/lib/oxcParse.mjs';

const apiRoot = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const repoRoot = resolve(apiRoot, '..');
const targetDir = join(apiRoot, 'src');
const baselinePath = join(apiRoot, 'scripts', '.unvalidated-bodies-baseline.json');

/** The primitive itself performs the one raw read every validated site goes through. */
const EXEMPT = new Set(['src/presentation/routes/requestBody.ts']);

const parse = loadParser(repoRoot);

const isNamedMember = (node, name) =>
  node.type === 'MemberExpression' && !node.computed && node.property.type === 'Identifier' && node.property.name === name;

const isReqJsonCall = (node) => node.type === 'CallExpression' && isNamedMember(node.callee, 'json') && isNamedMember(node.callee.object, 'req');

const isParseBodyCall = (node) => node.type === 'CallExpression' && node.callee.type === 'Identifier' && node.callee.name === 'parseBody';

/**
 * @param {import('../../scripts/lib/oxcParse.mjs').ParsedModule} parsed
 * @returns {number[]} 1-indexed lines of each raw read.
 */
function findRawBodyReads(parsed) {
  /** @type {number[]} */
  const lines = [];
  walk(parsed.program, (node, ancestors) => {
    if (isReqJsonCall(node) && !ancestors.some(isParseBodyCall)) lines.push(parsed.lineOf(node.start));
  });
  return lines;
}

/** @type {Record<string, number>} */
const baseline = existsSync(baselinePath) ? JSON.parse(readFileSync(baselinePath, 'utf8')) : {};
const updating = process.argv.includes('--update');

/** @type {Record<string, number>} */
const counts = {};
/** @type {Record<string, number[]>} */
const sites = {};
let scanned = 0;

for (const filePath of collectModuleSources(targetDir).filter(isCheckedTsSource)) {
  const relativePath = toPosix(relative(apiRoot, filePath));
  if (EXEMPT.has(relativePath)) continue;
  const text = readFileSync(filePath, 'utf8');
  scanned += 1;
  if (!text.includes('.json')) continue;
  const lines = findRawBodyReads(parse(filePath, text));
  if (lines.length === 0) continue;
  counts[relativePath] = lines.length;
  sites[relativePath] = lines;
}

const sortedCounts = Object.fromEntries(Object.keys(counts).sort().map((file) => [file, counts[file]]));
const total = Object.values(counts).reduce((sum, n) => sum + n, 0);

if (updating) {
  const raised = Object.entries(sortedCounts)
    .filter(([file, count]) => baseline[file] !== undefined && count > baseline[file])
    .map(([file, count]) => `${file}: ${baseline[file]} → ${count}`);
  // A file with no entry yet is being SEEDED — the one time a number may appear.
  // A file that is in the baseline at 0 or absent and now has reads has regressed.
  const appeared = Object.keys(sortedCounts).filter((file) => baseline[file] === undefined && Object.keys(baseline).length > 0);
  if (raised.length > 0 || appeared.length > 0) {
    console.error('Refusing to raise the unvalidated-body baseline — migrate the new sites to parseBody instead:');
    for (const entry of raised) console.error(`  ${entry}`);
    for (const file of appeared) console.error(`  ${file}: (new) ${sortedCounts[file]}`);
    process.exit(1);
  }
  writeFileSync(baselinePath, `${JSON.stringify(sortedCounts, null, 2)}\n`);
  console.log(`Unvalidated-body baseline updated: ${Object.keys(sortedCounts).length} file(s), ${total} raw read(s) from ${scanned} scanned.`);
  process.exit(0);
}

const regressions = [];
const slack = [];
for (const file of new Set([...Object.keys(baseline), ...Object.keys(sortedCounts)])) {
  const allowed = baseline[file] ?? 0;
  const actual = sortedCounts[file] ?? 0;
  if (actual > allowed) regressions.push({ file, allowed, actual });
  else if (actual < allowed) slack.push(`${file}: ${allowed} → ${actual}`);
}

if (regressions.length > 0) {
  console.error(`Unvalidated-body check failed — ${regressions.length} file(s) above baseline:`);
  for (const { file, allowed, actual } of regressions) {
    console.error(`\n  ${file}: ${actual} raw c.req.json read(s) (baseline ${allowed})`);
    console.error('  Read the body with parseBody(c, schema) from presentation/routes/requestBody.ts.');
    for (const line of sites[file] ?? []) console.error(`    ${file}:${line}`);
  }
  process.exit(1);
}

if (slack.length > 0) {
  console.error('Unvalidated-body check failed — the baseline has slack. Run `node scripts/check-unvalidated-bodies.mjs --update` to lock in:');
  for (const entry of slack) console.error(`  ${entry}`);
  process.exit(1);
}

console.log(`Unvalidated-body check passed: ${scanned} presentation files, ${total} raw read(s) across ${Object.keys(sortedCounts).length} file(s) at baseline.`);
