/**
 * scan-codebase: each analyzer family produces a finding on a planted example and none on a clean file.
 * Runs the real script over a tiny fixture tree (`node --test scripts/scan-codebase.test.mjs`).
 */
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { after, before, describe, it } from 'node:test';
import { fileURLToPath } from 'node:url';

const SCRIPT = resolve(dirname(fileURLToPath(import.meta.url)), 'scan-codebase.mjs');
const CLEAN = 'clean/add.ts';
const PLANTED = 'planted/bad.ts';
const PLANTED_SH = 'planted/clean-up.sh';

const BUNDLE_WEBVIEW = 'clients/vscode/media/webview';
const BUNDLE_RUNTIME = 'frontend/public/runtime-assets';
const SOURCE_WEBVIEW = 'packages/ui/webview';
const SECRET_KEY = `AKIA${'A'.repeat(16)}`;
const CREDS = 'planted/creds.ts';
const PASSWORD = 'P@ssw0rd!2024xyz';
const SHORT_SECRET = 'Zq9x';
const SAST_TOKEN = 'tok-Secret!value-77';

let work;
let findings;
let summary;
let allFindings;
let allSummary;

before(() => {
  work = mkdtempSync(join(tmpdir(), 'scan-codebase-'));
  const root = join(work, 'fixture');
  mkdirSync(join(root, 'clean'), { recursive: true });
  mkdirSync(join(root, 'planted'), { recursive: true });
  mkdirSync(join(root, 'node_modules', 'dep'), { recursive: true });
  writeFileSync(join(root, CLEAN), 'export const add = (a: number, b: number): number => a + b;\n');
  writeFileSync(join(root, PLANTED), [
    "import { readFileSync } from 'node:fs';",
    "import { execSync } from 'node:child_process';",
    // run-delta: sync-io, cors-permissive; code-shield: sast.eval, an AWS-shaped key.
    "export const read = () => readFileSync('/etc/hosts', 'utf8');",
    "export const wipe = () => execSync('ls');",
    "app.use(cors({ origin: '*', credentials: true }));",
    'export const run = (code: string) => eval(code);',
    `export const key = "AKIA${'A'.repeat(16)}";`,
    '',
  ].join('\n'));
  writeFileSync(join(root, PLANTED_SH), '#!/bin/sh\nrm -rf "$1"\n');
  // Credential lines: a punctuated password (code-shield secret), a short secret and a longer token on SAST (eval) lines.
  writeFileSync(join(root, CREDS), [
    `export const password = "${PASSWORD}";`,
    `export const apiKey = eval("${SHORT_SECRET}");`,
    `export const token = eval("${SAST_TOKEN}");`,
    '',
  ].join('\n'));
  // A planted problem under a skipped directory must never be reported.
  writeFileSync(join(root, 'node_modules', 'dep', 'index.js'), "eval(process.argv[2]);\n");
  // Minified bundle directories are skipped by PATH; a directory merely named 'webview' elsewhere is source and is scanned.
  for (const dir of [BUNDLE_WEBVIEW, BUNDLE_RUNTIME, SOURCE_WEBVIEW]) mkdirSync(join(root, dir), { recursive: true });
  writeFileSync(join(root, BUNDLE_WEBVIEW, 'main.js'), 'export const run = (code) => eval(code);\n');
  writeFileSync(join(root, BUNDLE_RUNTIME, 'rt.js'), 'export const run = (code) => eval(code);\n');
  writeFileSync(join(root, SOURCE_WEBVIEW, 'panel.ts'), 'export const panelRun = (snippet: string) => eval(snippet);\n');
  writeFileSync(join(root, 'rootfile.ts'), 'export const rootEval = (expression: string) => eval(expression);\n');

  const out = join(work, 'out');
  const run = spawnSync(process.execPath, [SCRIPT, '--root', root, '--out', out], { encoding: 'utf8', timeout: 240_000 });
  assert.equal(run.status, 0, `scan failed:\n${run.stdout}\n${run.stderr}`);
  findings = JSON.parse(readFileSync(join(out, 'findings.json'), 'utf8'));
  summary = readFileSync(join(out, 'summary.md'), 'utf8');

  // --all: one child per top-level directory, merged. Run once; the merge tests below read it.
  const allOut = join(work, 'out-all');
  const all = spawnSync(process.execPath, [SCRIPT, '--root', root, '--out', allOut, '--all', '--jobs', '2'], { encoding: 'utf8', timeout: 480_000 });
  assert.equal(all.status, 0, `--all scan failed:\n${all.stdout}\n${all.stderr}`);
  allFindings = JSON.parse(readFileSync(join(allOut, 'findings.json'), 'utf8'));
  allSummary = readFileSync(join(allOut, 'summary.md'), 'utf8');
});

after(() => { rmSync(work, { recursive: true, force: true }); });

const hit = (analyzer, ruleId, file = PLANTED) => findings.filter((f) => f.analyzer === analyzer && f.ruleId === ruleId && f.file === file);

describe('scan-codebase', () => {
  it('run-delta rules fire on the planted file', () => {
    assert.ok(hit('run-delta', 'rm-rf', PLANTED_SH).length >= 1, 'rm-rf on the shell script');
    for (const rule of ['sync-io', 'cors-permissive']) {
      assert.ok(hit('run-delta', rule).length >= 1, `run-delta ${rule} did not fire; got ${[...new Set(findings.map((f) => `${f.analyzer}/${f.ruleId}`))].join(', ')}`);
    }
  });

  it('code-shield secret and SAST rules fire on the planted file', () => {
    assert.ok(hit('code-shield', 'sast.eval').length >= 1, 'sast.eval');
    assert.ok(findings.some((f) => f.analyzer === 'code-shield' && f.file === PLANTED && f.ruleId.startsWith('secret.')), 'a secret rule');
  });

  it('a clean file and a skipped dependency directory produce no finding', () => {
    assert.deepEqual(findings.filter((f) => f.file === CLEAN), []);
    assert.deepEqual(findings.filter((f) => f.file.startsWith('node_modules/')), []);
  });

  it('every finding has the documented shape', () => {
    for (const f of findings) {
      assert.deepEqual(Object.keys(f).sort(), ['analyzer', 'file', 'line', 'message', 'ruleId', 'severity', 'snippet']);
    }
  });

  it('the summary lists counts, top files, skipped rules and the knowledge skip', () => {
    for (const heading of ['## Findings per analyzer / rule / severity', '## Top 20 files by findings', '## Skipped rules']) assert.ok(summary.includes(heading), heading);
    assert.ok(summary.includes('assertions-reduced'));
    assert.ok(summary.includes('| knowledge | god-module |'));
  });

  it('regression: minified bundle directories are skipped by path, a generically named source directory is not', () => {
    assert.deepEqual(findings.filter((f) => f.file.startsWith(`${BUNDLE_WEBVIEW}/`) || f.file.startsWith(`${BUNDLE_RUNTIME}/`)), []);
    assert.ok(findings.some((f) => f.file === `${SOURCE_WEBVIEW}/panel.ts` && f.ruleId === 'sast.eval'), 'packages/ui/webview is source and is scanned');
  });

  it('regression: no finding snippet carries a secret in full (run-delta and code-shield alike)', () => {
    assert.ok(findings.some((f) => f.file === PLANTED && f.snippet.includes('AKIA')), 'the secret line is reported');
    for (const f of findings) assert.ok(!f.snippet.includes(SECRET_KEY), `${f.analyzer}/${f.ruleId} leaked the key in its snippet`);
  });

  it('regression: a punctuated password is masked after its first 4 characters, not left in short runs', () => {
    const secret = findings.find((f) => f.file === CREDS && f.line === 1 && f.ruleId.startsWith('secret.'));
    assert.ok(secret, `the password line is reported; got ${findings.filter((f) => f.file === CREDS).map((f) => `${f.ruleId}@${f.line}`).join(', ')}`);
    assert.equal(secret.snippet, 'export const password = "P@ss…');
  });

  it('regression: a short secret on a credential line is never shown whole', () => {
    const sast = findings.find((f) => f.file === CREDS && f.line === 2 && f.ruleId === 'sast.eval');
    assert.ok(sast, 'the eval on the apiKey line is reported');
    assert.ok(!sast.snippet.includes(SHORT_SECRET), sast.snippet);
    assert.equal(sast.snippet, 'export const apiKey = eval…');
  });

  it('regression: a SAST finding on a credential-assignment line masks the assigned value', () => {
    const sast = findings.find((f) => f.file === CREDS && f.line === 3 && f.ruleId === 'sast.eval');
    assert.ok(sast, 'the eval on the token line is reported');
    assert.equal(sast.snippet, 'export const token = eval…');
  });

  it('regression: no snippet anywhere carries a planted credential', () => {
    for (const f of findings) {
      for (const value of [PASSWORD, SHORT_SECRET, SAST_TOKEN]) assert.ok(!f.snippet.includes(value), `${f.analyzer}/${f.ruleId}@${f.file}:${f.line} leaked ${value}`);
    }
  });

  it('regression: a non-credential SAST line keeps its full snippet', () => {
    const sast = findings.find((f) => f.file === PLANTED && f.ruleId === 'sast.eval');
    assert.equal(sast?.snippet, 'export const run = (code: string) => eval(code);');
  });
});

describe('scan-codebase --all', () => {
  const keyOf = (f) => `${f.analyzer}|${f.ruleId}|${f.file}|${f.line}`;

  it('regression: the merged findings are the single scan\'s findings (paths stay relative to --root)', () => {
    assert.deepEqual(allFindings.map(keyOf).sort(), findings.map(keyOf).sort());
  });

  it('the merged summary is one document with the analyzer table, root-level files included', () => {
    assert.ok(allSummary.includes('merged from'));
    assert.ok(allSummary.includes('## Analyzer status'));
    assert.ok(allFindings.some((f) => f.file === 'rootfile.ts' && f.ruleId === 'sast.eval'), 'a file directly under the root is scanned');
    assert.deepEqual(allFindings.filter((f) => f.file.startsWith('node_modules/')), []);
  });
});

describe('scan-codebase code health', () => {
  const root = () => join(work, 'health');
  const scanHealth = (name, args) => {
    const out = join(work, name);
    const run = spawnSync(process.execPath, [SCRIPT, '--root', root(), '--out', out, ...args], { encoding: 'utf8', timeout: 240_000 });
    assert.equal(run.status, 0, `scan failed:\n${run.stdout}\n${run.stderr}`);
    const read = (file) => JSON.parse(readFileSync(join(out, file), 'utf8'));
    return { out, findings: read('findings.json'), coverage: read('coverage.json'), summary: readFileSync(join(out, 'summary.md'), 'utf8') };
  };
  const healthReport = ({ out }) => JSON.parse(readFileSync(join(out, 'code-health.json'), 'utf8'));

  before(() => {
    mkdirSync(join(root(), 'src'), { recursive: true });
    // Enough files (100 or more) that --jobs 3 takes the worker path.
    for (let i = 0; i < 110; i++) writeFileSync(join(root(), 'src', `f${i}.ts`), `export const n${i} = ${i};\n`);
    const branches = Array.from({ length: 30 }, (_, i) => `  if (x === ${i}) return ${i + 1};\n`).join('');
    writeFileSync(join(root(), 'src', 'complex.ts'), `export function pick(x: number) {\n${branches}  return 0;\n}\n`);
    writeFileSync(join(root(), 'src', 'leak.ts'), 'export const poll = (tick: () => void) => {\n  setInterval(tick, 1000);\n};\n');
  });

  it('regression: a full scan reports complexity and memory, the same from workers and serially', () => {
    const parallel = scanHealth('health-parallel', ['--all', '--jobs', '3']);
    const serial = scanHealth('health-serial', ['--all', '--jobs', '1']);
    assert.deepEqual(parallel.findings.filter((f) => f.analyzer === 'code-health').map((f) => [f.file, f.ruleId, f.severity, f.line]), [
      ['src/complex.ts', 'high-complexity', 'warn', 1],
      ['src/leak.ts', 'memory-lifetime', 'warn', 2],
    ]);
    assert.deepEqual(parallel.findings, serial.findings);
    assert.deepEqual(parallel.coverage, serial.coverage);
    assert.deepEqual(healthReport(parallel), healthReport(serial));
    assert.equal(healthReport(parallel).topComplexity[0].maxComplexity, 31);
    assert.deepEqual(parallel.coverage.requiresStructure, ['coupling', 'hotspot']);
    for (const heading of ['## Most complex files', '## Memory risk (structural estimates)']) assert.ok(parallel.summary.includes(heading), heading);
  });

  it('regression: without the code-health stage, coverage still lists complexity as not measured and no earlier health report is left', () => {
    mkdirSync(join(work, 'health-off'), { recursive: true });
    writeFileSync(join(work, 'health-off', 'code-health.json'), '{}');
    const scan = scanHealth('health-off', ['--only', 'run-delta']);
    assert.ok(scan.coverage.requiresStructure.includes('complexity'));
    assert.ok(!existsSync(join(scan.out, 'code-health.json')));
    assert.deepEqual(scan.findings.filter((f) => f.analyzer === 'code-health'), []);
    assert.ok(!scan.summary.includes('## Most complex files'));
  });
});
