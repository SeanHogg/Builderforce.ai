/**
 * Duplicate-implementation gate for a coding session in this repo (AE-G090): did the work leave any duplicate
 * implementation behind? A THIN HOST of the one run-delta pipeline: it binds a git `SideTree` (before = `--base`, after =
 * the working tree) and hands it to `@builderforce/run-delta`, which detects, counts, diffs and decides. This script never
 * groups, counts or compares anything itself.
 *
 *   node scripts/check-duplicate-implementations.mjs                   changed files vs HEAD, scoped to their package dirs
 *   node scripts/check-duplicate-implementations.mjs --base origin/main
 *   node scripts/check-duplicate-implementations.mjs --all             the whole repository as scope
 *   node scripts/check-duplicate-implementations.mjs --json            the report's `duplication` as JSON
 *   node scripts/check-duplicate-implementations.mjs --consolidation   the work IS a consolidation: every surviving copy fails
 *   node scripts/check-duplicate-implementations.mjs --task "<text>"    the task text; run-delta's `consolidationIntent` decides
 *
 * Speed: the before side is read through ONE `git cat-file --batch` process and listed with one `git ls-tree` per scope, and the
 * scope is run-delta's `measuredDirs` (the changed files' nearest package, never the whole repository unless --all).
 *
 * Exit 1 when run-delta's `failingSurvivors(counts, consolidation)` is not empty, or the measurement did not complete; 0 otherwise.
 * What fails (introduced / grown copies; every copy on a consolidation) is run-delta's decision, never this script's.
 * Package TypeScript source is loaded through tsx (`./lib/rerunWithTsx.mjs`); run-delta's own `tsconfig` paths resolve its
 * `@builderforce/code/*` imports, so tsx is pointed at it before the re-run.
 */
import { readFile, writeFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { basename, dirname, join, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { parseArgs } from 'node:util';
import { git } from './lib/git.mjs';
import { openCatFileBatch } from './lib/gitCatFileBatch.mjs';
import { gitSideTree } from './lib/gitSideTree.mjs';
import { listRepoFiles } from './lib/repoFiles.mjs';
import { rerunWithTsx } from './lib/rerunWithTsx.mjs';
import { SKIP_DIRS } from './lib/skipDirs.mjs';

const REPO = resolve(dirname(fileURLToPath(import.meta.url)), '..');
process.env.TSX_TSCONFIG_PATH ??= join(REPO, 'packages', 'run-delta', 'tsconfig.json');
rerunWithTsx(import.meta.url);

const source = (path) => new URL(path, import.meta.url).href;
const {
  ALL_SESSION_FINDINGS, staticSessionDelta, duplicatesAnalyze, measuredDirs, memoryFingerprintCache, failingSurvivors, consolidationIntent,
  isDuplicateCandidatePath, duplicationSummaryLine, ANALYZER_TOOLS,
} =
  await import(source('../packages/run-delta/src/index.ts'));

// The parse port: oxc's NATIVE parser, installed with packages/code (the package whose source this script loads), the same
// version (0.161.0) the Worker's wasm build and the editor run, so the three hosts count identically.
const { parseSync } = await import(pathToFileURL(createRequire(join(REPO, 'packages', 'code', 'package.json')).resolve('oxc-parser')).href);
const parse = (path, text) => parseSync(path, text);

const { values } = parseArgs({
  options: {
    // `||`, not `??`: CI passes an empty AGENT_RUN_BASE on a manual run. Same base as check-tests-unchanged (CI's push `before` commit).
    base: { type: 'string', default: process.env.AGENT_RUN_BASE || 'HEAD' }, json: { type: 'boolean', default: false }, all: { type: 'boolean', default: false },
    consolidation: { type: 'boolean', default: false }, task: { type: 'string' },
  },
});

const repoGit = (args, opts = {}) => git(args, { cwd: REPO, ...opts });
const lines = (out) => out.split('\0').filter(Boolean);

// The central audit reuses this before/after measurement. Never export snippets or parameter values.
const reviewPath = process.env.BF_CHANGE_REVIEW;
const changed = [...new Set([
  ...lines(repoGit(['diff', '--name-only', '-z', values.base])),
  ...lines(repoGit(['ls-files', '-z', '--others', '--exclude-standard'])),
])].filter(isDuplicateCandidatePath).sort();

if (changed.length === 0) {
  if (reviewPath) await writeFile(reviewPath, JSON.stringify({ base: values.base, status: 'no-changed-code' }));
  console.log(`duplicate-implementations: no changed code files vs ${values.base}: nothing to check.`);
  process.exit(0);
}

const manifests = listRepoFiles(REPO, { pathspecs: [':(glob)**/package.json'], skipDirs: SKIP_DIRS, tolerateVanished: true })
  .filter((file) => basename(file) === 'package.json');
const intent = values.task !== undefined ? consolidationIntent(values.task) : { consolidation: values.consolidation, named: [] };
const dirs = values.all ? [''] : measuredDirs(changed, manifests, intent);
const tree = gitSideTree({
  base: values.base, git: repoGit, readWorking: (path) => readFile(join(REPO, path), 'utf8'), openBlobs: () => openCatFileBatch({ cwd: REPO }),
});
const onError = (error) => console.error(`duplicate-implementations: ${error instanceof Error ? error.message : String(error)}`);

// ONE fingerprint cache for both sides: a file unchanged between them is fingerprinted once. Unbounded: a CLI scan is one short process, and a bounded cache would refingerprint what it evicted.
const cache = memoryFingerprintCache(Infinity);
let report;
try {
  report = await staticSessionDelta(
    changed,
    { before: (path) => tree.read('before', path), after: (path) => tree.read('after', path) },
    undefined,
    { ...(reviewPath ? { limit: ALL_SESSION_FINDINGS } : {}), analyze: duplicatesAnalyze(tree, { dirs, cache, parse, onError }), analyzerTools: [ANALYZER_TOOLS.duplicates], named: intent.named },
  );
} finally {
  tree.close();
}
if (reviewPath) {
  const findings = report.findings.map(({ ruleId, dimension, severity, lineage, files, line, blocking }) =>
    ({ ruleId, dimension, severity, lineage, files, line, blocking }));
  await writeFile(reviewPath, JSON.stringify({
    base: values.base, status: report.headline, files: report.changedFiles.length, counts: report.counts,
    truncated: report.truncated, analyzers: report.analyzers, findings,
  }, null, 2));
}
const duplication = report.duplication;

if (values.json) console.log(JSON.stringify(duplication ?? null, null, 2));
else if (duplication) {
  console.log(duplicationSummaryLine(duplication));
  for (const s of duplication.survivors) {
    const lineage = s.grew ? 'grew' : s.lineage;
    console.log(`  [${lineage}] ${s.match}${s.name ? ` ${s.name}` : ''} — ${s.members.join(', ')}`);
  }
}

const survivors = duplication ? failingSurvivors(duplication, intent.consolidation).length : 0;
const measured = duplication?.measured === true;
if (!measured) console.error('duplicate-implementations: the duplicate measurement did not complete; that is a failure, not a pass.');
if (survivors > 0) console.error(`duplicate-implementations: ${survivors} duplicate group(s) fail the gate in scope [${dirs.join(', ') || '.'}].`);
else if (measured) console.log(`duplicate-implementations: no duplicate implementation fails the gate (scope: ${dirs.map((d) => d || '.').join(', ')}).`);
process.exit(survivors > 0 || !measured ? 1 : 0);
