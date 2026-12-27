/**
 * Duplicate-implementation gate for a coding session in this repo, or in another one with --repo (AE-G090): did the work leave any duplicate
 * implementation behind? A THIN HOST of the one run-delta pipeline: it binds a git `SideTree` (before = `--base`, after =
 * the working tree) and hands it to `@builderforce/agent-tools/run-delta`, which detects, counts, diffs and decides. This script never
 * groups, counts or compares anything itself.
 *
 *   node scripts/check-duplicate-implementations.mjs                   changed files vs HEAD, scoped to their package dirs
 *   node scripts/check-duplicate-implementations.mjs --base origin/main
 *   node scripts/check-duplicate-implementations.mjs --all             the whole repository as scope (measured even when nothing changed)
 *   node scripts/check-duplicate-implementations.mjs --json            the report's `duplication` as JSON
 *   node scripts/check-duplicate-implementations.mjs --consolidation   the work IS a consolidation: every surviving copy fails
 *   node scripts/check-duplicate-implementations.mjs --task "<text>"    the task text; run-delta's `consolidationIntent` decides
 *   node Builderforce.ai/scripts/check-duplicate-implementations.mjs --repo builderforce-inference --base <commit>
 *                                                                     measure ANOTHER git repo (relative to where you run it)
 *
 * Languages: JS/TS through oxc, and Rust, Python, Go, Java, C#, PHP, Ruby, Kotlin, Swift, C and C++ through tree-sitter (the
 * `duplicateSyntaxPort` binding this script hands run-delta). The summary line names the languages measured.
 *
 * --repo <path>: the target git checkout. git, `--base`, listing and reading all go to it; the tools (tsx, agent-tools' tsconfig,
 * oxc, tree-sitter) still load from THIS script's repo. Default: this script's repo, exactly as before. Scopes are the changed
 * files' nearest package of every scope ecosystem in `@builderforce/code/walk` `ECOSYSTEMS` (its manifest names and globs, e.g.
 * package.json, Cargo.toml, *.csproj, CMakeLists.txt / meson.build at the outermost folder); the root manifest never counts.
 *
 * Speed: the before side is read through ONE `git cat-file --batch` process and listed with one `git ls-tree` per scope, and the
 * scope is run-delta's `measuredDirs` (the changed files' nearest package, never the whole repository unless --all).
 *
 * --base is verified first (`./lib/gitBase.mjs`: it must name a commit in the target repo, never start with `-`); git then sees
 * only the resolved sha. Platform alternatives (per-platform copies run-delta reports apart from the survivors) print after them.
 *
 * Exit 1 when run-delta's `failingSurvivors(counts, consolidation)` is not empty, or the measurement did not complete; 0 otherwise.
 * What fails (introduced / grown copies; every copy on a consolidation) is run-delta's decision, never this script's.
 * Package TypeScript source is loaded through tsx (`./lib/rerunWithTsx.mjs`); the agent-tools `tsconfig` paths resolve its
 * `@builderforce/code/*` imports, so tsx is pointed at it before the re-run.
 */
import { readFile, writeFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { parseArgs } from 'node:util';
import { allGroupLines, duplicationLines } from './lib/duplicationReport.mjs';
import { git } from './lib/git.mjs';
import { verifiedBase } from './lib/gitBase.mjs';
import { openCatFileBatch } from './lib/gitCatFileBatch.mjs';
import { gitSideTree } from './lib/gitSideTree.mjs';
import { rerunWithTsx } from './lib/rerunWithTsx.mjs';
import { SKIP_DIRS } from './lib/skipDirs.mjs';
import { listScopeManifests, rememberInvokedCwd, resolveTargetRepo } from './lib/targetRepo.mjs';

/** The repo the TOOLS load from (this script's); the repo MEASURED is `REPO` (`--repo`, default this one). */
const TOOL_REPO = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const invokedCwd = rememberInvokedCwd();
process.env.TSX_TSCONFIG_PATH ??= join(TOOL_REPO, 'packages', 'agent-tools', 'tsconfig.json');
rerunWithTsx(import.meta.url);

const source = (path) => new URL(path, import.meta.url).href;
const {
  ALL_SESSION_FINDINGS, staticSessionDelta, duplicatesAnalyze, measuredDirs, memoryFingerprintCache, failingSurvivors, consolidationIntent,
  isDuplicateCandidatePath, duplicationSummaryLine, ANALYZER_TOOLS, measuredLanguages, isScopeManifestPath, SCOPE_MANIFEST_NAMES,
} =
  await import(source('../packages/agent-tools/src/run-delta/index.ts'));
// The tree-sitter port for every non-JS language: the ONE Node binding (`duplicateSyntaxPort`), wasms from packages/code's deps.
const { duplicateSyntaxPort } = await import(source('../packages/code/src/parse/node/index.ts'));
const syntax = duplicateSyntaxPort();
const languages = measuredLanguages({ syntax });

// The parse port: oxc's NATIVE parser, installed with packages/code (the package whose source this script loads), the same
// version (0.161.0) the Worker's wasm build and the editor run, so the three hosts count identically.
const { parseSync } = await import(pathToFileURL(createRequire(join(TOOL_REPO, 'packages', 'code', 'package.json')).resolve('oxc-parser')).href);
const parse = (path, text) => parseSync(path, text);

const { values } = parseArgs({
  options: {
    // `||`, not `??`: CI passes an empty AGENT_RUN_BASE on a manual run. Same base as check-tests-unchanged (CI's push `before` commit).
    base: { type: 'string', default: process.env.AGENT_RUN_BASE || 'HEAD' }, json: { type: 'boolean', default: false }, all: { type: 'boolean', default: false },
    consolidation: { type: 'boolean', default: false }, task: { type: 'string' }, repo: { type: 'string' },
  },
});

let REPO;
try {
  REPO = resolveTargetRepo(values.repo, { invokedCwd, toolRepo: TOOL_REPO });
} catch (error) {
  console.error(`duplicate-implementations: ${error instanceof Error ? error.message : String(error)}`);
  process.exit(1);
}
const repoGit = (args, opts = {}) => git(args, { cwd: REPO, ...opts });
const lines = (out) => out.split('\0').filter(Boolean);
/** The commit `--base` names, verified in the TARGET repo before any git command sees it; `values.base` stays the display name. */
let BASE;
try {
  BASE = verifiedBase(values.base, repoGit);
} catch (error) {
  console.error(`duplicate-implementations: ${error instanceof Error ? error.message : String(error)}`);
  process.exit(1);
}

// The central audit reuses this before/after measurement. Never export snippets or parameter values.
const reviewPath = process.env.BF_CHANGE_REVIEW;
const changed = [...new Set([
  ...lines(repoGit(['diff', '--name-only', '-z', '--end-of-options', BASE, '--'])),
  ...lines(repoGit(['ls-files', '-z', '--others', '--exclude-standard'])),
])].filter((path) => isDuplicateCandidatePath(path, languages)).sort();

// --all measures the whole repository even with nothing changed (a baseline count).
if (changed.length === 0 && !values.all) {
  if (reviewPath) await writeFile(reviewPath, JSON.stringify({ base: values.base, status: 'no-changed-code' }));
  console.log(`duplicate-implementations: no changed code files vs ${values.base}: nothing to check.`);
  process.exit(0);
}

const manifests = listScopeManifests(REPO, { names: SCOPE_MANIFEST_NAMES, isScopeManifestPath, skipDirs: SKIP_DIRS });
const intent = values.task !== undefined ? consolidationIntent(values.task) : { consolidation: values.consolidation, named: [] };
const dirs = values.all ? [''] : measuredDirs(changed, manifests, intent, languages);
const tree = gitSideTree({
  base: BASE, git: repoGit, readWorking: (path) => readFile(join(REPO, path), 'utf8'), openBlobs: () => openCatFileBatch({ cwd: REPO }),
});
const onError = (error) => console.error(`duplicate-implementations: ${error instanceof Error ? error.message : String(error)}`);

// ONE fingerprint cache for both sides: a file unchanged between them is fingerprinted once. Unbounded: a CLI scan is one short process, and a bounded cache would refingerprint what it evicted.
const cache = memoryFingerprintCache(Infinity);
const analyze = duplicatesAnalyze(tree, { dirs, cache, parse, syntax, onError });
let report;
/** --all: the analyzer's own after-side groups, every one (the session report lists only the groups touching changed files). */
let allGroups;
try {
  report = await staticSessionDelta(
    changed,
    { before: (path) => tree.read('before', path), after: (path) => tree.read('after', path) },
    undefined,
    { ...(reviewPath ? { limit: ALL_SESSION_FINDINGS } : {}), analyze, analyzerTools: [ANALYZER_TOOLS.duplicates], named: intent.named },
  );
  // Every measured fingerprint is cached by now, so this re-reads the working tree and groups. A file that did not parse is never
  // cached, so it is parsed (and reported) again.
  if (values.all && !values.json) allGroups = await analyze('after', ANALYZER_TOOLS.duplicates);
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
  for (const line of duplicationLines(duplication)) console.log(line);
  if (allGroups?.status === 'ok') for (const line of allGroupLines(allGroups.findings)) console.log(line);
}

const survivors = duplication ? failingSurvivors(duplication, intent.consolidation).length : 0;
const measured = duplication?.measured === true;
if (!measured) console.error('duplicate-implementations: the duplicate measurement did not complete; that is a failure, not a pass.');
if (survivors > 0) console.error(`duplicate-implementations: ${survivors} duplicate group(s) fail the gate in scope [${dirs.join(', ') || '.'}].`);
else if (measured) console.log(`duplicate-implementations: no duplicate implementation fails the gate (scope: ${dirs.map((d) => d || '.').join(', ')}).`);
process.exit(survivors > 0 || !measured ? 1 : 0);
