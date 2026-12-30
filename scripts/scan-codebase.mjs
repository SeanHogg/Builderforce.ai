/**
 * Whole-codebase scan: runs the product's DETERMINISTIC analyzers over an entire tree (not a diff) and writes the findings.
 *
 *   node scripts/scan-codebase.mjs [--root <dir>] [--out <dir>] [--profile pr-diff|visualizer] [--max-bytes <n>]
 *                                  [--all] [--jobs <n>] [--top <dir>] [--no-cache]
 *
 *   --jobs  parallel reads and CPU processing (default 6). Use 1 to run serially.
 *   --all   explicitly scan the entire tree, incompatible with --top.
 *   --no-cache  force analysis even if the last local report matches every input.
 *   --top   restrict the walk to one top-level directory or '.' for the root files.
 *
 * Analyzers (reused through their public exports, never reimplemented; `./lib/scanCodebaseAnalyzers.mjs`):
 *   run-delta   `@builderforce/agent-tools/run-delta`'s rule registry + the duplicates analyzer (oxc for JS/TS, the tree-sitter
 *               `duplicateSyntaxPort` for every other language). The rules are delta-based, so the whole tree is fed as ADDED
 *               files (before = empty): every rule sees all code. Rules that compare two sides (a removed guard, fewer
 *               assertions, a breaking API...) cannot fire on an all-added tree and are listed as skipped.
 *   code-shield `@builderforce/agent-tools/code-shield` `scanText` with SECRET_RULES + SAST_RULES (profile `pr-diff`).
 *   knowledge   cold file graph for cycles, partition violations and god modules.
 *   guards      registered project checks share the duplicate detector's oxc parse.
 *   code-health cyclomatic complexity and structural memory risks per production file (estimates, not measured heap).
 *   --only takes a comma-separated subset of the stages run-delta (with knowledge and guards), code-shield and code-health.
 *
 * Files: every extension of the ONE grammar registry (`packages/code/src/parse/grammars.ts` `GRAMMAR_BY_EXT`) plus the non-code
 * text formats (`./lib/scanCodebaseWalk.mjs`).
 *
 * Output: `<out>/findings.json` (array of { analyzer, ruleId, severity, file, line, message, snippet }), `<out>/code-health.json`
 * (complexity and memory totals, the highest-ranked files, and what could not be measured) and `<out>/summary.md`.
 * Package TypeScript source is loaded through tsx (`./lib/rerunWithTsx.mjs`), exactly as check-duplicate-implementations does.
 * --baseline <file> fails on new finding keys. Add --update to record the current keys after a successful scan.
 * Exit 0 when the scan completed (findings are the product, not a failure); 1 when an analyzer could not be loaded or crashed.
 */
import { parallelFacts, startDelta } from '../packages/agent-tools/src/scan/node/scanWorkers.mjs';
import { snapshotKey, readReports, recordReports } from '../packages/agent-tools/src/scan/node/scanCache.mjs';
import { mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';
import { rerunWithTsx } from './lib/rerunWithTsx.mjs';
import { scanExit } from '../packages/agent-tools/src/scan/node/index.mjs';
import { readSnapshot } from './lib/scanCodebaseAll.mjs';
import { measureHealthRows, runCodeHealth, runCodeShield, runRunDelta } from './lib/scanCodebaseAnalyzers.mjs';
import { generatedCopyStatus } from '../packages/agent-tools/src/run-delta/analysis/generatedCopies.mjs';
import { renderSummary } from './lib/scanCodebaseSummary.mjs';
import { textExtensions, walk } from './lib/scanCodebaseWalk.mjs';

const REPO = resolve(dirname(fileURLToPath(import.meta.url)), '..');
process.env.TSX_TSCONFIG_PATH ??= join(REPO, 'packages', 'agent-tools', 'tsconfig.json');
process.env.SCAN_CWD ??= process.cwd(); // the re-run changes the working directory; relative --root/--out stay relative to the caller's
rerunWithTsx(import.meta.url);

const STAGES = [['code-shield', runCodeShield], ['run-delta', runRunDelta], ['code-health', runCodeHealth]];
const ALL_STAGES = STAGES.map(([name]) => name).join(',');

const { values } = parseArgs({
  options: {
    root: { type: 'string', default: REPO },
    out: { type: 'string', default: join(REPO, 'scan-out') },
    profile: { type: 'string', default: 'pr-diff' },
    'max-bytes': { type: 'string' },
    only: { type: 'string', default: ALL_STAGES },
    'agent-tools': { type: 'boolean', default: false },
    inputs: { type: 'string' },
    tool: { type: 'string' },
    args: { type: 'string' },
    all: { type: 'boolean', default: false },
    jobs: { type: 'string', default: '6' },
    top: { type: 'string' },
    baseline: { type: 'string' },
    'no-cache': { type: 'boolean', default: false },
    update: { type: 'boolean', default: false },
  },
});
const ROOT = resolve(process.env.SCAN_CWD, values.root);
const OUT = resolve(process.env.SCAN_CWD, values.out);
const MAX_BYTES = Number(values['max-bytes'] ?? 1024 * 1024);
const started = Date.now();
const baseline = values.baseline && resolve(process.env.SCAN_CWD, values.baseline);
if (values.update && !baseline) throw new Error('--update requires --baseline <path>');

if (values.all && values.top) throw new Error('--all and --top are mutually exclusive');
if (values.inputs && !values['agent-tools']) throw new Error('--inputs requires --agent-tools');
if (values['agent-tools'] && (values.only !== ALL_STAGES || values.top || values.update))
  throw new Error('Agent Tools requires every analyzer and a complete workspace. Use --root to select a workspace.');
const suite = values['agent-tools'] ? await import('../packages/agent-tools/src/workspace-mcp/cli.ts') : undefined;
if (values.args !== undefined && !values.tool) throw new Error('--args requires --tool');
if (values.tool !== undefined) {
  if (!suite || !values.tool || values.inputs || baseline) throw new Error('Use pnpm agent-tools --tool <name> [--args <json>]');
  const args = JSON.parse(values.args === '-' ? readFileSync(0, 'utf8') : values.args ?? '{}');
  const result = await suite.runOne(ROOT, values.tool, args);
  await new Promise(done => process.stdout.write(JSON.stringify(result.data) + '\n', done));
  process.exit(result.ok ? 0 : 1);
}
const inputs = values.inputs ? JSON.parse(readFileSync(resolve(process.env.SCAN_CWD, values.inputs), 'utf8')) : {};
mkdirSync(OUT, { recursive: true });

const findings = [];
const analyzerStatus = []; // { analyzer, status, detail }
const skipped = []; // { analyzer, rule, reason }

const { GRAMMAR_BY_EXT } = await import(new URL('../packages/code/src/parse/grammars.ts', import.meta.url).href);
const { gitIgnoredMatcher } = await import('../packages/agent-tools/src/node-git-ignore.ts');
const ignored = await gitIgnoredMatcher(ROOT, undefined, { strict: true });
const { files, stats } = walk(ROOT, values.top, { ignored, out: OUT, maxBytes: MAX_BYTES, explicitLimit: !!values['max-bytes'], textExt: textExtensions(GRAMMAR_BY_EXT) });
const { texts, readers } = await readSnapshot(files, stats, Number(values.jobs));
let note = values.all ? 'merged from ' + readers + ' readers before graph and duplicate analysis' : undefined;

const timingsMs = { snapshot: Date.now() - started };
const generatedCopies = generatedCopyStatus(texts);
const ctx = { timingsMs, repo: REPO, out: OUT, profile: values.profile, texts };
const ONLY = new Set(values.only.split(','));
const reusable = ROOT === REPO && !values.top && !values['no-cache'] && !values['max-bytes'] &&
  !baseline && !process.env.CI && !stats.unreadable && STAGES.every(([name]) => ONLY.has(name));
const key = reusable && snapshotKey(texts, [
  ROOT, process.version, process.platform, process.arch, values.profile, readFileSync(join(REPO, 'pnpm-lock.yaml'), 'utf8'),
]);
const cached = readReports(OUT, key);
if (cached) {
  for (const row of cached.findings) findings.push(row);
  for (const row of cached.skipped) skipped.push(row);
  analyzerStatus.push(...cached.analyzerStatus);
  note = 'Reused verified reports for an unchanged snapshot';
  console.error('scan-codebase: ' + note);
}

// A stage that is off or crashes writes no report, so an earlier run's must not stay beside the new findings.
if (!cached) for (const file of ['coverage.json', 'code-health.json']) rmSync(join(OUT, file), { force: true });

if (!cached && ONLY.has('run-delta') && readers > 1 && texts.size >= 100) {
  if (readers >= 4 && texts.size >= 1000) ctx.delta = startDelta(texts);
  ctx.pending = parallelFacts(texts, REPO, readers, ONLY.has('code-shield') ? values.profile : undefined, ONLY.has('code-health')).catch(error => ({ error }));
}
if (!cached && ONLY.has('code-health')) ctx.healthRows = measureHealthRows(ctx);
const stages = STAGES.filter(([n]) => !cached && ONLY.has(n));
const reports = await Promise.all(stages.map(async ([name, run]) => {
  const report = { findings: [], skipped: [], analyzerStatus: [] };
  const t0 = Date.now();
  try {
    Object.assign(report, await run({ ...ctx, ...report }));
    timingsMs[name] = Date.now() - t0;
    console.error(`scan-codebase: ${name} done in ${((Date.now() - t0) / 1000).toFixed(1)}s`);
  } catch (error) {
    report.analyzerStatus.push({ analyzer: name, status: 'crashed', detail: error instanceof Error ? (error.stack ?? error.message).split('\n').slice(0, 6).join(' / ') : String(error) });
  }
  return report;
}));
for (const report of reports) {
  for (const finding of report.findings) findings.push(finding);
  for (const row of report.skipped) skipped.push(row);
  analyzerStatus.push(...report.analyzerStatus);
}

await ctx.delta?.close();

// ---- output ---------------------------------------------------------------------------------------------------------------
writeFileSync(join(OUT, 'findings.json'), JSON.stringify(findings, null, 1));

const seconds = ((Date.now() - started) / 1000).toFixed(1);
const health = cached?.health ?? reports.find(report => report.health)?.health;
writeFileSync(join(OUT, 'summary.md'), renderSummary({ health, generatedCopies, note, root: ROOT, maxBytes: MAX_BYTES, findings, analyzerStatus, skipped, stats, filesScanned: texts.size, seconds }));
// Machine-readable coverage accompanies both scan modes.
writeFileSync(join(OUT, 'meta.json'), JSON.stringify({ generatedCopies, filesScanned: texts.size, stats, analyzerStatus, skipped, timingsMs, reused: !!cached }));
if (key && analyzerStatus.every(a => a.status === 'ok')) recordReports(OUT, key);

console.log(`scan-codebase: ${texts.size} files, ${findings.length} findings in ${seconds}s -> ${OUT}`);
for (const a of analyzerStatus) console.log(`  ${a.analyzer}: ${a.status} (${a.detail})`);
const exit = scanExit({ analyzerStatus, findings }, { baseline, update: values.update });
const batch = await suite?.runAll(ROOT, OUT, inputs, { findings, analyzerStatus, texts });
process.exit(exit || (batch && !batch.ok ? 1 : 0));
