/**
 * Whole-codebase scan: runs the product's DETERMINISTIC analyzers over an entire tree (not a diff) and writes the findings.
 *
 *   node scripts/scan-codebase.mjs [--root <dir>] [--out <dir>] [--profile pr-diff|visualizer] [--max-bytes <n>]
 *                                  [--all [--jobs <n>]] [--top <dir>]
 *
 *   --all   repo-level mode: one child scan per top-level directory (plus one for the root's own files), `--jobs` at a time
 *           (default 4), each with NODE_OPTIONS=--max-old-space-size=8192, merged into ONE findings.json + summary.md.
 *           Cross-directory duplicates are not found in this mode (each child sees only its own directory).
 *   --top   scan only `<root>/<dir>` (`.` = the root's own files); paths stay relative to --root. The `--all` children use it.
 *
 * Analyzers (reused through their public exports, never reimplemented; `./lib/scanCodebaseAnalyzers.mjs`):
 *   run-delta   `@builderforce/agent-tools/run-delta`'s rule registry + the duplicates analyzer (oxc for JS/TS, the tree-sitter
 *               `duplicateSyntaxPort` for every other language). The rules are delta-based, so the whole tree is fed as ADDED
 *               files (before = empty): every rule sees all code. Rules that compare two sides (a removed guard, fewer
 *               assertions, a breaking API...) cannot fire on an all-added tree and are listed as skipped.
 *   code-shield `@builderforce/code-shield` `scanText` with SECRET_RULES + SAST_RULES (profile `pr-diff`).
 *   knowledge   builderforce-memory's knowledge rules (god-module, io-in-loop, cycle, clone, stale, partition) run over a fact
 *               graph seeded from a built knowledge index; there is none to read here, so they are skipped with that reason.
 *
 * Files: every extension of the ONE grammar registry (`packages/code/src/parse/grammars.ts` `GRAMMAR_BY_EXT`) plus the non-code
 * text formats (`./lib/scanCodebaseWalk.mjs`).
 *
 * Output: `<out>/findings.json` (array of { analyzer, ruleId, severity, file, line, message, snippet }) and `<out>/summary.md`.
 * Package TypeScript source is loaded through tsx (`./lib/rerunWithTsx.mjs`), exactly as check-duplicate-implementations does.
 * --baseline <file> fails on new finding keys. Add --update to record the current keys after a successful scan.
 * Exit 0 when the scan completed (findings are the product, not a failure); 1 when an analyzer could not be loaded or crashed.
 */
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';
import { rerunWithTsx } from './lib/rerunWithTsx.mjs';
import { scanExit } from '../packages/agent-tools/src/scan/node/index.mjs';
import { scanAll } from './lib/scanCodebaseAll.mjs';
import { runCodeShield, runRunDelta } from './lib/scanCodebaseAnalyzers.mjs';
import { KNOWLEDGE_SKIP_REASON, SKIPPED_KNOWLEDGE_RULES } from './lib/scanCodebaseRules.mjs';
import { renderSummary } from './lib/scanCodebaseSummary.mjs';
import { textExtensions, walk } from './lib/scanCodebaseWalk.mjs';

const REPO = resolve(dirname(fileURLToPath(import.meta.url)), '..');
process.env.TSX_TSCONFIG_PATH ??= join(REPO, 'packages', 'agent-tools', 'tsconfig.json');
process.env.SCAN_CWD ??= process.cwd(); // the re-run changes the working directory; relative --root/--out stay relative to the caller's
rerunWithTsx(import.meta.url);

const { values } = parseArgs({
  options: {
    root: { type: 'string', default: REPO },
    out: { type: 'string', default: join(REPO, 'scan-out') },
    profile: { type: 'string', default: 'pr-diff' },
    'max-bytes': { type: 'string', default: String(1024 * 1024) },
    only: { type: 'string', default: 'run-delta,code-shield' },
    all: { type: 'boolean', default: false },
    jobs: { type: 'string', default: '4' },
    top: { type: 'string' },
    baseline: { type: 'string' },
    update: { type: 'boolean', default: false },
  },
});
const ROOT = resolve(process.env.SCAN_CWD, values.root);
const OUT = resolve(process.env.SCAN_CWD, values.out);
const MAX_BYTES = Number(values['max-bytes']);
const started = Date.now();
const baseline = values.baseline && resolve(process.env.SCAN_CWD, values.baseline);
if (values.update && !baseline) throw new Error('--update requires --baseline <path>');

if (values.all) {
  await scanAll({
    script: fileURLToPath(import.meta.url), root: ROOT, out: OUT, profile: values.profile, maxBytes: MAX_BYTES, only: values.only,
    jobs: values.jobs, started, baseline, update: values.update,
  });
}
mkdirSync(OUT, { recursive: true });

const findings = [];
const analyzerStatus = []; // { analyzer, status, detail }
const skipped = []; // { analyzer, rule, reason }

const { GRAMMAR_BY_EXT } = await import(new URL('../packages/code/src/parse/grammars.ts', import.meta.url).href);
const { files, stats } = walk(ROOT, values.top, { maxBytes: MAX_BYTES, textExt: textExtensions(GRAMMAR_BY_EXT) });
const texts = new Map();
for (const f of files) {
  let text;
  try { text = readFileSync(f.full, 'utf8'); } catch { stats.unreadable += 1; continue; }
  // Bundled / minified output is not source: any line this long is generated (the shared skip list cannot name every bundle dir).
  if (/[^\n]{3000}/.test(text)) { stats.generated += 1; continue; }
  texts.set(f.rel, text);
}

const ctx = { repo: REPO, out: OUT, profile: values.profile, texts, findings, skipped, analyzerStatus };
const ONLY = new Set(values.only.split(','));
for (const [name, run] of [['code-shield', runCodeShield], ['run-delta', runRunDelta]].filter(([n]) => ONLY.has(n))) {
  const t0 = Date.now();
  try {
    await run(ctx);
    console.error(`scan-codebase: ${name} done in ${((Date.now() - t0) / 1000).toFixed(1)}s`);
  } catch (error) {
    analyzerStatus.push({ analyzer: name, status: 'crashed', detail: error instanceof Error ? (error.stack ?? error.message).split('\n').slice(0, 6).join(' / ') : String(error) });
  }
}
for (const rule of SKIPPED_KNOWLEDGE_RULES) skipped.push({ analyzer: 'knowledge', rule, reason: KNOWLEDGE_SKIP_REASON });

// ---- output ---------------------------------------------------------------------------------------------------------------
writeFileSync(join(OUT, 'findings.json'), JSON.stringify(findings, null, 1));

const seconds = ((Date.now() - started) / 1000).toFixed(1);
writeFileSync(join(OUT, 'summary.md'), renderSummary({ root: ROOT, maxBytes: MAX_BYTES, findings, analyzerStatus, skipped, stats, filesScanned: texts.size, seconds }));
// The parts a `--all` run merges: everything the summary needs that findings.json does not carry.
writeFileSync(join(OUT, 'meta.json'), JSON.stringify({ filesScanned: texts.size, stats, analyzerStatus, skipped }));

console.log(`scan-codebase: ${texts.size} files, ${findings.length} findings in ${seconds}s -> ${OUT}`);
for (const a of analyzerStatus) console.log(`  ${a.analyzer}: ${a.status} (${a.detail})`);
process.exit(scanExit({ analyzerStatus, findings }, { baseline, update: values.update }));
