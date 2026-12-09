/**
 * The repository's code-size baseline report: production code lines (non-blank, non-comment), test lines, files over
 * 400 lines and the largest files, measured with `@builderforce/code/measure` — the SAME algorithm as the run delta's
 * `code.lines`, the `measure_code_size` tool and `/loc`. Never a copy of it.
 *
 * Package TypeScript source is loaded through tsx (`./lib/rerunWithTsx.mjs` re-runs this script under it when it was
 * started as plain node, which is how the api's guard runner starts it).
 *   node scripts/measure-code-size.mjs                    whole-repo summary, delta vs scripts/code-size.baseline.json, and each named scope
 *   node scripts/measure-code-size.mjs --scope 'api/**'   a subset (repeatable; `@builderforce/code/walk` globs)
 *   node scripts/measure-code-size.mjs --scopes           ONLY the named scopes, each against its baseline (no whole-repo walk)
 *   node scripts/measure-code-size.mjs --check            --scopes, and exit 1 when a scope's production lines or god files rose, or a line budget is breached
 *   node scripts/measure-code-size.mjs --update           lower the baseline with this measurement; it NEVER raises a held number
 *   node scripts/measure-code-size.mjs --update --rebaseline   ONE-TIME seeding: store this measurement, up or down
 *
 * Named scopes live in the baseline file as data (`codeSizeScopes.ts`); so do combined ceilings over several scopes, as
 * `lineBudgets` (checked by `codeSizeLineBudget.ts`: `--check` also exits 1 on a ceiling exceeded, a scope it names that
 * was not measured, or a malformed entry). `--update` carries `lineBudgets` through unchanged. `--check` is the guard (registered in
 * `api/scripts/checks.manifest.mjs`): it skips the whole-repository total, which is too slow for a guard. A plain run and
 * `--scopes` are REPORTS and exit 0. `--update` exits 1 when it refused to raise a number. Excluded as bundled or vendored
 * output: `packages/bfi-web/**`, `clients/vscode/media/webview/**`, and any `node_modules` / `dist` / `build` / `.next` /
 * `out` / `coverage` / `vendor` / `generated` directory.
 */
import { readFile, writeFile } from 'node:fs/promises';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';
import { git } from './lib/git.mjs';
import { rerunWithTsx } from './lib/rerunWithTsx.mjs';

rerunWithTsx(import.meta.url);

const source = (path) => new URL(path, import.meta.url).href;
const {
  summarizeCodeSize, diffCodeSize, isMeasuredCodePath, parseCodeSizeBaseline, CODE_SIZE_BASELINE_PATH,
  scopeMatcher, pathsInAnyScope, compareScopes, lowerScopes, parseCodeSizeLineBudgets, checkLineBudgets, droppedLineBudgetCount,
} = await import(source('../packages/code/src/measure/index.ts'));
const { filterByGlob, isInSkippedDir } = await import(source('../packages/code/src/walk/index.ts'));

const REPO = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const BUNDLED_PREFIXES = ['packages/bfi-web/', 'clients/vscode/media/webview/'];
const EXTRA_SKIPPED_DIRS = new Set(['generated']);
const READ_BATCH = 64;

const { values } = parseArgs({
  options: {
    update: { type: 'boolean', default: false },
    scope: { type: 'string', multiple: true, default: [] },
    scopes: { type: 'boolean', default: false },
    check: { type: 'boolean', default: false },
    rebaseline: { type: 'boolean', default: false },
  },
});
const scopeOnly = values.scopes || values.check;

if (values.update && (values.scope.length > 0 || scopeOnly)) {
  process.stderr.write('measure-code-size: --update records the whole repository; drop --scope / --scopes / --check\n');
  process.exit(2);
}

if (values.rebaseline && !values.update) {
  process.stderr.write('measure-code-size: --rebaseline only makes sense with --update\n');
  process.exit(2);
}

const fmt = (n) => n.toLocaleString('en-US');
const signed = (n) => `${n > 0 ? '+' : ''}${fmt(n)}`;

const excluded = (path) => BUNDLED_PREFIXES.some((p) => path.startsWith(p)) || isInSkippedDir(path)
  || path.split('/').slice(0, -1).some((seg) => EXTRA_SKIPPED_DIRS.has(seg.toLowerCase()));

const baselinePath = join(REPO, CODE_SIZE_BASELINE_PATH);
let baseline = null;
let rawLineBudgets; // carried through `--update` exactly as stored: a budget is only ever changed by a decision, never by a measurement
try {
  const baselineText = await readFile(baselinePath, 'utf8');
  baseline = parseCodeSizeBaseline(baselineText);
  try { rawLineBudgets = JSON.parse(baselineText).lineBudgets; } catch { /* not JSON: parseCodeSizeBaseline already reported it */ }
  if (!baseline) process.stderr.write(`measure-code-size: ${CODE_SIZE_BASELINE_PATH} is not a baseline file\n`);
} catch (error) {
  process.stderr.write(`measure-code-size: no baseline to compare with (${error.message}); run with --update\n`);
}
const scopes = baseline?.scopes ?? [];
const lineBudgets = parseCodeSizeLineBudgets(rawLineBudgets);

if (values.check && scopes.length === 0) {
  // A guard with nothing to hold would pass vacuously: that is a failure, not a pass.
  process.stderr.write(`measure-code-size: --check found no named scopes in ${CODE_SIZE_BASELINE_PATH}\n`);
  process.exit(1);
}

if (values.check && droppedLineBudgetCount(rawLineBudgets) > 0) {
  // A budget the parser dropped would never be checked: fail closed, like the zero-scopes guard above.
  process.stderr.write(`measure-code-size: --check found a malformed lineBudgets entry in ${CODE_SIZE_BASELINE_PATH}\n`);
  process.exit(1);
}

const tracked = git(['ls-files', '-z'], { cwd: REPO }).split('\0').filter(Boolean);
let paths = tracked.filter((p) => isMeasuredCodePath(p) && !excluded(p));
if (values.scope.length > 0) paths = [...new Set(values.scope.flatMap((glob) => filterByGlob(paths, glob)))].sort();
if (scopeOnly) paths = pathsInAnyScope(paths, scopes);

const files = [];
for (let i = 0; i < paths.length; i += READ_BATCH) {
  const batch = await Promise.all(paths.slice(i, i + READ_BATCH).map(async (path) => {
    try {
      return { path, text: await readFile(join(REPO, path), 'utf8') };
    } catch (error) {
      // A tracked file that is gone from disk (a deletion not yet committed) is reported, not counted as empty.
      process.stderr.write(`measure-code-size: skipped ${path}: ${error.message}\n`);
      return undefined;
    }
  }));
  files.push(...batch.filter(Boolean));
}

/** Each named scope measured over the files read. */
const measureScopes = () => scopes.map((scope) => {
  const inScope = scopeMatcher(scope);
  const s = summarizeCodeSize(files.filter((f) => inScope(f.path)), { topN: 0 });
  return { name: scope.name, productionLines: s.codeLines, testLines: s.testCodeLines, godFiles: s.godFiles };
});

const printScopes = (measured) => {
  console.log('\nnamed scopes (production lines / test lines / god files, vs baseline)');
  for (const scope of scopes) {
    const m = measured.find((x) => x.name === scope.name);
    console.log(`  ${scope.name.padEnd(16)} ${fmt(m.productionLines).padStart(8)} (${signed(m.productionLines - scope.productionLines)})`
      + `  ${fmt(m.testLines).padStart(8)} (${signed(m.testLines - scope.testLines)})`
      + `  ${String(m.godFiles).padStart(4)} (${signed(m.godFiles - scope.godFiles)})`);
  }
};

const budgetMeasured = (budget, measured) => budget.scopes.reduce((n, s) => n + (measured.find((x) => x.name === s)?.productionLines ?? 0), 0);

const printBudgets = (measured) => {
  if (lineBudgets.length === 0) return;
  console.log('\nline budgets (production lines across scopes / ceiling)');
  for (const b of lineBudgets) console.log(`  ${b.name.padEnd(16)} ${fmt(budgetMeasured(b, measured))} / ${fmt(b.maxProductionLines)}`);
};

const printBreaches = (breaches) => {
  for (const b of breaches) {
    const missing = b.missingScopes.length > 0 ? ` (no measurement for scope(s): ${b.missingScopes.join(', ')})` : '';
    process.stderr.write(`  ${b.name}: production lines ${fmt(b.measured)} / ${fmt(b.max)}${b.measured > b.max ? ` (${signed(b.measured - b.max)} over)` : ''}${missing}\n`);
  }
};

const printRises = (rises, verb) => {
  for (const r of rises) {
    process.stderr.write(`  ${r.name}: ${r.metric === 'productionLines' ? 'production lines' : 'god files'} ${verb} ${fmt(r.baseline)} -> ${fmt(r.measured)} (${signed(r.measured - r.baseline)})\n`);
  }
};

if (scopeOnly) {
  const measured = measureScopes();
  printScopes(measured);
  printBudgets(measured);
  if (!values.check) process.exit(0);
  const rises = compareScopes(scopes, measured);
  const breaches = checkLineBudgets(lineBudgets, measured);
  if (rises.length === 0 && breaches.length === 0) {
    console.log(`\ncheck:code-size OK: no named scope rose above its baseline${lineBudgets.length > 0 ? ' and every line budget holds' : ''}`);
    process.exit(0);
  }
  if (rises.length > 0) {
    process.stderr.write(`\ncheck:code-size: ${rises.length} number(s) rose above ${CODE_SIZE_BASELINE_PATH}. Make the change smaller, or delete code in the same scope.\n`);
    printRises(rises, 'rose from');
  }
  if (breaches.length > 0) {
    process.stderr.write(`\ncheck:code-size: ${breaches.length} line budget(s) in ${CODE_SIZE_BASELINE_PATH} breached. Delete code in the budgeted scopes.\n`);
    printBreaches(breaches);
  }
  process.exit(1);
}

const summary = summarizeCodeSize(files, { topN: 25 });
const commit = git(['rev-parse', '--short=9', 'HEAD'], { cwd: REPO, trim: true });

console.log(`code lines      ${fmt(summary.codeLines)}`);
console.log(`test lines      ${fmt(summary.testCodeLines)}`);
console.log(`god files >400  ${fmt(summary.godFiles)}`);
console.log(`files           ${fmt(summary.files)}`);
console.log('\nlargest production files');
for (const f of summary.largest.slice(0, 10)) console.log(`  ${String(f.physicalLines).padStart(6)}  ${f.path}`);
console.log('\nby top folder (code / test)');
for (const [dir, n] of Object.entries(summary.byTopDir).sort((a, b) => b[1].code - a[1].code)) console.log(`  ${dir.padEnd(24)} ${fmt(n.code).padStart(10)} ${fmt(n.test).padStart(10)}`);

if (values.update) {
  // Only ever LOWER what is held: the whole-repo production lines and god files, and each scope's.
  const stored = baseline?.summary;
  const wholeRose = !values.rebaseline && stored && (summary.codeLines > stored.codeLines || summary.godFiles > stored.godFiles);
  const { scopes: nextScopes, refused } = lowerScopes(scopes, measureScopes(), { rebaseline: values.rebaseline });
  const next = {
    measuredAt: wholeRose ? baseline.measuredAt : new Date().toISOString().slice(0, 10),
    commit: wholeRose ? baseline.commit : commit,
    // The held numbers only: the largest-file list and per-folder split are the report, not the baseline.
    summary: wholeRose ? stored : {
      files: summary.files, codeLines: summary.codeLines, testCodeLines: summary.testCodeLines, godFiles: summary.godFiles,
    },
    ...(Array.isArray(rawLineBudgets) && rawLineBudgets.length > 0 ? { lineBudgets: rawLineBudgets } : {}),
    ...(nextScopes.length > 0 ? { scopes: nextScopes } : {}),
  };
  await writeFile(baselinePath, `${JSON.stringify(next, null, 2)}\n`);
  console.log(`\nbaseline written: ${CODE_SIZE_BASELINE_PATH} (${wholeRose ? baseline.commit : commit})`);
  if (wholeRose) {
    process.stderr.write(`measure-code-size: REFUSED to raise the whole-repository baseline (production lines ${fmt(stored.codeLines)} -> ${fmt(summary.codeLines)}, god files ${stored.godFiles} -> ${summary.godFiles}); the stored summary is kept\n`);
  }
  if (refused.length > 0) {
    process.stderr.write('measure-code-size: REFUSED to raise a scope baseline; the stored numbers are kept:\n');
    printRises(refused, 'would rise from');
  }
  process.exit(wholeRose || refused.length > 0 ? 1 : 0);
}

if (baseline && values.scope.length === 0) {
  const d = diffCodeSize(baseline.summary, summary);
  console.log(`\nvs baseline ${baseline.measuredAt} (${baseline.commit})`);
  console.log(`  code lines  ${signed(d.codeLines)} (${d.percent > 0 ? '+' : ''}${d.percent}%)`);
  console.log(`  test lines  ${signed(d.testCodeLines)}`);
  console.log(`  god files   ${signed(d.godFiles)}`);
  console.log(`  files       ${signed(d.files)}`);
  if (scopes.length > 0) {
    const measured = measureScopes();
    printScopes(measured);
    printBudgets(measured);
  }
} else if (baseline) {
  console.log('\n(a --scope run is not compared with the whole-repo baseline)');
}
