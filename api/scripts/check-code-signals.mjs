#!/usr/bin/env node
/**
 * Code-signal ratchet (docs/specs/zero-cost-platform.md section 0.3, 0.5): the duplication and anti-pattern signals the
 * 2026-12-05 walkthroughs found, each a regex with fixed globs in `scripts/code-signals.json`. This counts every
 * signal over the git-tracked files (tests never counted) and fails when a count is ABOVE its baseline. Each phase of the
 * program lowers counts toward their targets; nothing may raise one.
 *
 *   node scripts/check-code-signals.mjs                       # CI / `npm test`
 *   node scripts/check-code-signals.mjs --update              # lower baselines to the counts; refuses to raise one
 *   node scripts/check-code-signals.mjs --update --rebaseline # ONE-TIME seeding: record the measured counts, up or down
 *
 * The counting and the ratchet keys live in `./lib/codeSignals.mjs` (pinned by its test); the compare, the output and the
 * exit code are `reportRatchet`'s, as every ratchet guard's. `scripts/code-signals.json` is the source of truth for the
 * baselines; `reportRatchet` is handed a derived baseline file (`<id>#1..<id>#baseline`), because it compares keys.
 * `manual` signals are listed, never counted.
 */
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { git } from '../../scripts/lib/git.mjs';
import { baselineText, candidatePaths, compileSignals, countFile, lowerBaselines, readSignals, signalFindings, signalsFileText } from './lib/codeSignals.mjs';
import { reportRatchet } from '../../scripts/lib/ratchet.mjs';

const REPO = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..');
const SIGNALS_PATH = join(REPO, 'scripts', 'code-signals.json');
const update = process.argv.includes('--update');
const rebaseline = process.argv.includes('--rebaseline');

if (rebaseline && !update) {
  console.error('check-code-signals: --rebaseline only makes sense with --update');
  process.exit(2);
}

const document = JSON.parse(readFileSync(SIGNALS_PATH, 'utf8'));
const signals = readSignals(SIGNALS_PATH);
const compiled = compileSignals(signals);

const tracked = git(['ls-files', '-z'], { cwd: REPO, maxBuffer: 256 * 1024 * 1024 }).split('\0').filter(Boolean);
const counts = new Map(compiled.map((c) => [c.signal.id, 0]));
for (const path of candidatePaths(compiled, tracked)) {
  let text;
  try {
    text = readFileSync(join(REPO, path), 'utf8');
  } catch (error) {
    // A tracked file that is gone from disk (a deletion not yet committed) is reported, not counted as empty.
    console.error(`check-code-signals: skipped ${path}: ${error.message}`);
    continue;
  }
  countFile(compiled, path, text, counts);
}

const manual = signals.filter((s) => s.manual);
if (manual.length > 0) {
  console.log(`check-code-signals: ${manual.length} manual signal(s), listed and not counted: ${manual.map((s) => `${s.id} ${s.baseline} (target ${s.target})`).join(', ')}`);
}

let held = signals;
if (update) {
  const lowered = lowerBaselines(signals, counts, { rebaseline });
  held = lowered.signals;
  writeFileSync(SIGNALS_PATH, signalsFileText(document, held));
  for (const r of lowered.refused) {
    console.error(`check-code-signals: REFUSED to raise ${r.id}: ${r.now}/${r.baseline}; its baseline is kept (use --rebaseline once, to seed a regex that was never measured)`);
  }
}

// reportRatchet compares KEYS read from a file: the derived baseline is a throw-away beside the real one in the JSON.
const scratch = mkdtempSync(join(tmpdir(), 'code-signals-'));
const baselinePath = join(scratch, 'baseline.txt');
writeFileSync(baselinePath, baselineText(held));
process.on('exit', () => rmSync(scratch, { recursive: true, force: true }));

await reportRatchet({
  name: 'check-code-signals',
  baselinePath,
  // The baseline is a temp file, so `<baseline dir>/adjudications` would be `<tmp>/adjudications`: name the real one.
  adjudicationsDir: join(dirname(fileURLToPath(import.meta.url)), 'adjudications'),
  findings: signalFindings(held, counts),
  unit: 'code-signal occurrence(s)',
  header: 'Derived from scripts/code-signals.json.',
  fixHint:
    'A signal count rose above its baseline in scripts/code-signals.json: new code repeats a pattern a phase of\n' +
    '    docs/specs/zero-cost-platform.md is removing. Use the one shared helper the signal names instead of adding a copy.\n' +
    '    (In this guard --update only LOWERS baselines, so it cannot be used to accept a rise.)',
  update: false,
});
