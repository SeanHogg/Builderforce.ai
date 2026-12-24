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
 * Analyzers (reused through their public exports, never reimplemented):
 *   run-delta   `@builderforce/run-delta`'s rule registry + the duplicates analyzer. The rules are delta-based, so the whole
 *               tree is fed as ADDED files (before = empty): every rule sees all code. Rules that compare two sides (a removed
 *               guard, fewer assertions, a breaking API...) cannot fire on an all-added tree and are listed as skipped.
 *   code-shield `@builderforce/code-shield` `scanText` with SECRET_RULES + SAST_RULES (profile `pr-diff`).
 *   knowledge   builderforce-memory's knowledge rules (god-module, io-in-loop, cycle, clone, stale, partition) run over a fact
 *               graph seeded from a built knowledge index; there is none to read here, so they are skipped with that reason.
 *
 * Output: `<out>/findings.json` (array of { analyzer, ruleId, severity, file, line, message, snippet }) and `<out>/summary.md`.
 * Package TypeScript source is loaded through tsx (`./lib/rerunWithTsx.mjs`), exactly as check-duplicate-implementations does.
 * Exit 0 when the scan completed (findings are the product, not a failure); 1 when an analyzer could not be loaded or crashed.
 */
import { createHash } from 'node:crypto';
import { createRequire } from 'node:module';
import { spawn } from 'node:child_process';
import { mkdirSync, readdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { dirname, join, relative, resolve, sep } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { parseArgs } from 'node:util';
import { collectSourceFiles } from './lib/collectSourceFiles.mjs';
import { rerunWithTsx } from './lib/rerunWithTsx.mjs';
import { SKIP_DIRS } from './lib/skipDirs.mjs';

const REPO = resolve(dirname(fileURLToPath(import.meta.url)), '..');
process.env.TSX_TSCONFIG_PATH ??= join(REPO, 'packages', 'run-delta', 'tsconfig.json');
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
  },
});
const ROOT = resolve(process.env.SCAN_CWD, values.root);
const OUT = resolve(process.env.SCAN_CWD, values.out);
const MAX_BYTES = Number(values['max-bytes']);
const started = Date.now();

const TEXT_EXT = new Set(['.ts', '.tsx', '.js', '.jsx', '.mjs', '.cjs', '.json', '.yaml', '.yml', '.toml', '.sql', '.sh', '.py', '.rs', '.html', '.css', '.env',
  // Every other language the duplicate detector reads through tree-sitter.
  '.go', '.java', '.cs', '.php', '.rb', '.kt', '.kts', '.swift', '.c', '.h', '.cc', '.cpp', '.cxx', '.hh', '.hpp', '.hxx']);
const TEXT_NAMES = new Set(['Dockerfile', '.env', '.npmrc']);
const SKIP_FILES = /(^|\/)(package-lock\.json|pnpm-lock\.yaml|yarn\.lock|Cargo\.lock|bun\.lockb?)$|\.min\.(js|css)$|\.map$/;
/**
 * Minified bundle directories, skipped by PATH (relative to --root) because their names ('webview', 'runtime-assets') are
 * too generic for the shared SKIP_DIRS: a source directory elsewhere may legitimately be called 'webview'.
 */
const SKIP_PATH_PREFIXES = ['clients/vscode/media/webview/', 'frontend/public/runtime-assets/'];

/** Rules that compare a before and an after side: on an all-added tree they have nothing to compare, so they are not run. */
const SKIPPED_RUN_DELTA_RULES = {
  'assertion-edited-with-impl': 'compares a test edit against an implementation edit (needs a real diff)',
  'assertions-reduced': 'compares assertion counts before vs after',
  'api-breaking': 'compares exported signatures before vs after',
  'method-widened': 'compares an HTTP route/method set before vs after',
  'guard-removed': 'a guard removed between sides',
  'guard-weakened': 'a guard replaced by a weaker one between sides',
  'entry-removed': 'an entry point removed between sides',
  'test-deleted': 'a test file deleted between sides',
  'snapshot-updated-with-impl': 'a snapshot changed alongside implementation',
  'matcher-weakened': 'a matcher weakened between sides',
  'timeout-raised': 'a timeout raised between sides',
  'delta-config-changed': 'the repo gate config edited by a run',
  'out-of-scope-change': 'needs the run plan',
  'error-handling-removed': 'error handling removed between sides',
  'timeout-retry-changed': 'a timeout/retry changed between sides',
  'engines-changed': 'engines field changed between sides',
  'route-schema-changed': 'a route schema changed between sides',
  'force-push': 'a git operation, not source text',
  'env-var-added': 'informational: every process.env read is "added" on an all-added tree (config inventory, not a defect)',
  'untested-change': 'a change-vs-test correlation: on an all-added tree it flags every source file without a sibling test (coverage inventory, not a defect)',
  'api-added': 'informational: on an all-added tree every export is "added" (surface inventory, not a defect)',
  'entry-added': 'informational: every entry point is "added" on an all-added tree',
  'capability-added': 'informational: every capability use is "added" on an all-added tree',
  'infra-surface-added': 'informational: every infra surface is "added" on an all-added tree',
};

const posix = (p) => p.split(sep).join('/');

/**
 * The files to scan under `root` (all of it, or only `top`: a top-level directory name, or '.' for the root's own files),
 * through the shared walker and the shared SKIP_DIRS. Paths are relative to `root` either way.
 */
function walk(root, top) {
  const stats = { oversize: 0, binaryOrOther: 0, unreadable: 0, generated: 0 };
  const start = top && top !== '.' ? join(root, top) : root;
  const all = collectSourceFiles(start, {
    match: () => true,
    skipDirs: SKIP_DIRS,
    skip: top === '.' ? () => true : undefined,
    symlinks: 'skip',
    sorted: true,
    tolerateVanished: true,
  });
  const files = [];
  for (const full of all) {
    const name = full.slice(full.lastIndexOf(sep) + 1);
    const dot = name.lastIndexOf('.');
    const ext = dot >= 0 ? name.slice(dot) : '';
    const rel = posix(relative(root, full));
    if (SKIP_PATH_PREFIXES.some((prefix) => rel.startsWith(prefix))) { stats.generated += 1; continue; }
    if (!(TEXT_EXT.has(ext) || TEXT_NAMES.has(name)) || SKIP_FILES.test(rel)) { stats.binaryOrOther += 1; continue; }
    let size;
    try { size = statSync(full).size; } catch { stats.unreadable += 1; continue; }
    if (size > MAX_BYTES) { stats.oversize += 1; continue; }
    files.push({ rel, full });
  }
  files.sort((a, b) => (a.rel < b.rel ? -1 : 1));
  return { files, stats };
}

// ---- output helpers (shared by a single scan and the --all merge) ------------------------------------------------------------
const count = (items, keyOf) => {
  const m = new Map();
  for (const f of items) m.set(keyOf(f), (m.get(keyOf(f)) ?? 0) + 1);
  return [...m.entries()].sort((a, b) => b[1] - a[1]);
};
const table = (rows, head) => [`| ${head.join(' | ')} |`, `| ${head.map(() => '---').join(' | ')} |`, ...rows.map((r) => `| ${r.join(' | ')} |`)].join('\n');

function renderSummary({ findings, analyzerStatus, skipped, stats, filesScanned, seconds, note }) {
  const byFile = count(findings, (f) => f.file).slice(0, 20);
  return [
    '# Codebase scan summary', '',
    `- root: \`${ROOT}\``, `- files scanned: ${filesScanned} (skipped: ${stats.oversize} over ${MAX_BYTES} bytes, ${stats.binaryOrOther} non-text/lock/min, ${stats.generated} generated/bundled (a line over 3000 chars, or a minified-bundle directory), ${stats.unreadable} unreadable)`,
    `- findings: ${findings.length}`, `- run time: ${seconds}s`, ...(note ? [`- ${note}`] : []), '',
    '## Analyzer status', '', table(analyzerStatus.map((a) => [a.analyzer, a.status, a.detail.replace(/\|/g, '/')]), ['analyzer', 'status', 'detail']), '',
    '## Findings per analyzer / rule / severity', '', table(count(findings, (f) => `${f.analyzer}\u0000${f.ruleId}\u0000${f.severity}`).map(([k, n]) => [...k.split('\u0000'), n]), ['analyzer', 'rule', 'severity', 'count']), '',
    '## Top 20 files by findings', '', table(byFile.map(([file, n]) => [`\`${file}\``, n]), ['file', 'findings']), '',
    '## Skipped rules', '', table(skipped.map((s) => [s.analyzer, s.rule, s.reason.replace(/\|/g, '/')]), ['analyzer', 'rule', 'reason']), '',
  ].join('\n');
}

/** One part (a `--top` child's output) merged into the repo-level result. Pure: parts in, merged result out. */
function mergeParts(parts) {
  const findings = parts.flatMap((p) => p.findings);
  const stats = { oversize: 0, binaryOrOther: 0, unreadable: 0, generated: 0 };
  const byAnalyzer = new Map();
  const seenSkips = new Set();
  const skipped = [];
  let filesScanned = 0;
  for (const p of parts) {
    filesScanned += p.meta.filesScanned;
    for (const k of Object.keys(stats)) stats[k] += p.meta.stats[k] ?? 0;
    for (const a of p.meta.analyzerStatus) {
      const prev = byAnalyzer.get(a.analyzer) ?? { analyzer: a.analyzer, status: 'ok', detail: [] };
      if (a.status !== 'ok') prev.status = a.status;
      prev.detail.push(`${p.top}: ${a.detail}`);
      byAnalyzer.set(a.analyzer, prev);
    }
    for (const s of p.meta.skipped) {
      const key = `${s.analyzer}\u0000${s.rule}\u0000${s.reason}`;
      if (!seenSkips.has(key)) { seenSkips.add(key); skipped.push(s); }
    }
  }
  findings.sort((a, b) => (a.file < b.file ? -1 : a.file > b.file ? 1 : a.line - b.line));
  const analyzerStatus = [...byAnalyzer.values()].map((a) => ({ ...a, detail: a.detail.join('; ') }));
  return { findings, stats, analyzerStatus, skipped, filesScanned };
}

/** The directories `--all` scans: every non-skipped top-level directory, plus '.' (the root's own files). */
function topLevelUnits(root) {
  const dirs = readdirSync(root, { withFileTypes: true })
    .filter((e) => e.isDirectory() && !e.isSymbolicLink() && !SKIP_DIRS.skips(e.name, root))
    .map((e) => e.name)
    .sort();
  return ['.', ...dirs];
}

function runChild(top, partOut) {
  const args = [
    ...process.execArgv, fileURLToPath(import.meta.url),
    '--root', ROOT, '--out', partOut, '--top', top, '--profile', values.profile, '--max-bytes', String(MAX_BYTES), '--only', values.only,
  ];
  return new Promise((resolveChild) => {
    const child = spawn(process.execPath, args, {
      stdio: ['ignore', 'ignore', 'inherit'],
      env: { ...process.env, NODE_OPTIONS: `${process.env.NODE_OPTIONS ?? ''} --max-old-space-size=8192`.trim() },
    });
    child.on('error', (error) => { console.error(`scan-codebase: ${top}: ${error.message}`); resolveChild({ top, code: 1 }); });
    child.on('close', (code) => resolveChild({ top, code: code ?? 1 }));
  });
}

async function scanAll() {
  const units = topLevelUnits(ROOT);
  const jobs = Math.max(1, Number(values.jobs) || 1);
  const queue = [...units];
  const results = [];
  const worker = async () => {
    for (let top = queue.shift(); top !== undefined; top = queue.shift()) {
      const partOut = join(OUT, 'parts', top === '.' ? '_root' : top);
      const result = await runChild(top, partOut);
      console.error(`scan-codebase: ${top} done (exit ${result.code})`);
      results.push({ ...result, partOut });
    }
  };
  await Promise.all(Array.from({ length: Math.min(jobs, units.length) }, worker));
  const parts = [];
  const failed = [];
  for (const r of results.sort((a, b) => (a.top < b.top ? -1 : 1))) {
    try {
      parts.push({
        top: r.top,
        findings: JSON.parse(readFileSync(join(r.partOut, 'findings.json'), 'utf8')),
        meta: JSON.parse(readFileSync(join(r.partOut, 'meta.json'), 'utf8')),
      });
    } catch (error) {
      failed.push(`${r.top}: no readable output (${error instanceof Error ? error.message : String(error)})`);
    }
    if (r.code !== 0 && !failed.some((f) => f.startsWith(`${r.top}:`))) failed.push(`${r.top}: exit ${r.code}`);
  }
  const merged = mergeParts(parts);
  for (const f of failed) merged.analyzerStatus.push({ analyzer: 'scan-all', status: 'crashed', detail: f });
  const seconds = ((Date.now() - started) / 1000).toFixed(1);
  mkdirSync(OUT, { recursive: true });
  writeFileSync(join(OUT, 'findings.json'), JSON.stringify(merged.findings, null, 1));
  writeFileSync(join(OUT, 'summary.md'), renderSummary({ ...merged, seconds, note: `merged from ${parts.length} parts (${units.length} top-level units); cross-directory duplicates are not detected in --all mode` }));
  console.log(`scan-codebase --all: ${merged.filesScanned} files, ${merged.findings.length} findings in ${seconds}s -> ${OUT}`);
  for (const a of merged.analyzerStatus) console.log(`  ${a.analyzer}: ${a.status}`);
  process.exit(merged.analyzerStatus.some((a) => a.status !== 'ok') ? 1 : 0);
}

if (values.all) await scanAll();
mkdirSync(OUT, { recursive: true });

const findings = [];
const analyzerStatus = []; // { analyzer, status, detail }
const skipped = []; // { analyzer, rule, reason }

const { files, stats } = walk(ROOT, values.top);
const texts = new Map();
for (const f of files) {
  let text;
  try { text = readFileSync(f.full, 'utf8'); } catch { stats.unreadable += 1; continue; }
  // Bundled / minified output is not source: any line this long is generated (the shared skip list cannot name every bundle dir).
  if (/[^\n]{3000}/.test(text)) { stats.generated += 1; continue; }
  texts.set(f.rel, text);
}

/**
 * A value keeps at most its first 4 characters, and never more than half of itself, so a short secret is not shown whole.
 * A leading quote is kept so the snippet still reads as a string literal.
 */
const maskValue = (value) => {
  const [, quote = '', body = ''] = value.match(/^(["'`]?)([\s\S]*)$/) ?? [];
  if (!body) return value;
  return `${quote}${body.slice(0, Math.min(4, Math.floor(body.length / 2)))}…`;
};

/** A line that assigns a credential (`password = …`, `apiKey: …`, `TOKEN := …`): everything after the operator is the value. */
const CREDENTIAL_ASSIGNMENT = /^(.*?(?:password|passwd|secret|token|api[_-]?key|private[_-]?key)[\w-]*["'\]]?\s*(?::=|=|:)\s*)(.*)$/i;
/** Any assignment: a secret finding's value is whatever follows the first `:=`, `=` or `:`. */
const ANY_ASSIGNMENT = /^(.*?(?::=|=|:)\s*)(.*)$/;

/**
 * A finding's snippet never carries a secret. A credential-assignment line (any analyzer) and every secret finding mask the
 * whole value after its first 4 characters; a secret line with no assignment masks every string literal and token-like run.
 */
const maskSnippet = (line, secret) => {
  const credential = line.match(CREDENTIAL_ASSIGNMENT);
  if (credential?.[2]) return `${credential[1]}${maskValue(credential[2])}`;
  if (!secret) return line;
  const assigned = line.match(ANY_ASSIGNMENT);
  if (assigned?.[2]) return `${assigned[1]}${maskValue(assigned[2])}`;
  return line
    .replace(/(["'`])([^"'`]+)\1/g, (_, q, body) => `${maskValue(`${q}${body}`)}${q}`)
    .replace(/[^\s"'`]{8,}/g, (t) => maskValue(t));
};

/** A run-delta rule that reports a secret (`secret-added`): its snippet is the line holding it, so it is masked like code-shield's. */
const isSecretRule = (ruleId) => /secret/i.test(ruleId ?? '');

const lineSnippet = (path, line) => {
  const text = texts.get(path);
  if (!text || !line) return '';
  return (text.split('\n')[line - 1] ?? '').trim().slice(0, 200);
};

// ---- run-delta ------------------------------------------------------------------------------------------------------------
async function runRunDelta() {
  const source = (p) => new URL(p, import.meta.url).href;
  const rd = await import(source('../packages/run-delta/src/index.ts'));
  const { computeRunDelta, defaultDimensionRegistry, duplicatesAnalyze, memoryFingerprintCache, ANALYZER_TOOLS } = rd;
  const { parseSync } = await import(pathToFileURL(createRequire(join(REPO, 'packages', 'code', 'package.json')).resolve('oxc-parser')).href);
  // Non-JS languages (Rust, Python, Go, ...) through the ONE Node tree-sitter binding.
  const { duplicateSyntaxPort } = await import(source('../packages/code/src/parse/node/index.ts'));

  const registry = defaultDimensionRegistry();
  const sha = (text) => createHash('sha256').update(text).digest('hex');
  const changed = [];
  const sideTexts = new Map();
  for (const [path, text] of texts) {
    const hash = sha(text);
    sideTexts.set(path, { path, text: text.replace(/\r\n/g, '\n'), hash });
    changed.push({ path, afterHash: hash, attribution: 'run-authored', status: 'added' });
  }
  for (const [id, reason] of Object.entries(SKIPPED_RUN_DELTA_RULES)) skipped.push({ analyzer: 'run-delta', rule: id, reason });

  const rules = registry.rules.filter((r) => !(r.id in SKIPPED_RUN_DELTA_RULES));
  const tree = {
    list: async (side) => (side === 'after' ? [...texts.keys()] : []),
    read: async (side, path) => (side === 'after' ? texts.get(path) ?? null : null),
  };
  const errors = [];
  const analyze = duplicatesAnalyze(tree, {
    dirs: [''], cache: memoryFingerprintCache(Infinity), parse: (path, text) => parseSync(path, text), syntax: duplicateSyntaxPort(),
    onError: (e) => errors.push(e instanceof Error ? e.message : String(e)),
  });
  const empty = { manifestGeneration: '', merkleRoot: '', findings: [], imports: new Map(), badges: new Map(), meta: {} };
  const delta = await computeRunDelta(
    { runId: 'scan-codebase', mode: 'interactive', files: changed },
    { ...registry, rules, metrics: registry.metrics.filter(metric => metric.reads.every(input => input === "content")), analyzers: registry.analyzers.filter((row) => row.tool === ANALYZER_TOOLS.duplicates) },
    {
      texts: async (side) => (side === 'after' ? sideTexts : new Map()),
      facts: async () => empty,
      churn: async () => new Map(),
      pastScores: async () => [],
      analyze,
    },
  );
  const ruleStatus = new Map();
  // Record actual measurement status, including rules that produced no findings.
  writeFileSync(join(OUT, 'coverage.json'), JSON.stringify({
    dimensions: delta.dimensions.map(({ id, verdict, reasons, findings, metrics }) => ({
      id, verdict, reasons, findings: findings.length, metrics,
      rules: rules.filter(r => r.dimension === id).map(r => r.id),
    })),
    requiresStructure: registry.metrics.filter(metric => metric.reads.includes('structure')).map(metric => metric.id),
    additionalAnalyzers: registry.analyzers.filter(row => row.tool !== ANALYZER_TOOLS.duplicates).map(row => row.tool),
  }, null, 2));
  for (const dim of delta.dimensions) {
    for (const m of dim.measuredBy ?? []) ruleStatus.set(m.tool ?? m.id ?? JSON.stringify(m), m);
    for (const f of dim.findings) {
      const at = f.evidence.find((e) => e.side === 'after') ?? f.evidence[0];
      const file = at?.path ?? f.identity.members?.[0]?.split('#')[0] ?? '';
      const members = f.ruleId === 'duplicate-implementation' ? f.evidence.map((e) => `${e.path}:${e.line ?? '?'}`).join(' | ') : '';
      const snippet = at?.snippet ?? lineSnippet(file, at?.line);
      findings.push({
        analyzer: 'run-delta', ruleId: f.ruleId, severity: f.severity, file, line: at?.line ?? 0,
        message: `${f.dimension}: ${Object.entries(f.params).map(([k, v]) => `${k}=${v}`).join(' ')}${members ? ` ${members}` : ''}`.trim(),
        snippet: maskSnippet(snippet, isSecretRule(f.ruleId)),
      });
    }
    if (dim.verdict === 'not_measured' && dim.reasons?.length) skipped.push({ analyzer: 'run-delta', rule: `dimension ${dim.id}`, reason: dim.reasons.join(', ') });
  }
  const measured = [...ruleStatus.values()].filter((m) => m.status && m.status !== 'ok' && m.status !== 'measured');
  for (const m of measured) skipped.push({ analyzer: 'run-delta', rule: m.tool ?? m.id ?? '?', reason: `${m.status}${m.reason ? `: ${m.reason}` : ''}` });
  analyzerStatus.push({ analyzer: 'run-delta', status: 'ok', detail: `${rules.length} rules + duplicates over ${texts.size} files${errors.length ? `; ${errors.length} parse errors (files not measured for duplicates)` : ''}` });
}

// ---- code-shield ----------------------------------------------------------------------------------------------------------
async function runCodeShield() {
  const cs = await import(new URL('../packages/code-shield/src/index.ts', import.meta.url).href);
  let n = 0;
  for (const [path, text] of texts) {
    for (const f of cs.scanText({ path, content: text }, values.profile)) {
      n += 1;
      findings.push({
        analyzer: 'code-shield', ruleId: f.ruleId ?? 'unknown', severity: f.severity ?? 'warning', file: path,
        line: f.line ?? 0, message: `[${f.category}] ${f.title}`, snippet: maskSnippet(lineSnippet(path, f.line), f.category === 'secret'),
      });
    }
  }
  analyzerStatus.push({ analyzer: 'code-shield', status: 'ok', detail: `profile ${values.profile}, ${n} findings over ${texts.size} files` });
}

const ONLY = new Set(values.only.split(','));
for (const [name, run] of [['code-shield', runCodeShield], ['run-delta', runRunDelta]].filter(([n]) => ONLY.has(n))) {
  const t0 = Date.now();
  try {
    await run();
    console.error(`scan-codebase: ${name} done in ${((Date.now() - t0) / 1000).toFixed(1)}s`);
  } catch (error) {
    analyzerStatus.push({ analyzer: name, status: 'crashed', detail: error instanceof Error ? (error.stack ?? error.message).split('\n').slice(0, 6).join(' / ') : String(error) });
  }
}
for (const rule of ['god-module', 'io-in-loop', 'cycle', 'clone', 'stale', 'partition']) {
  skipped.push({ analyzer: 'knowledge', rule, reason: 'runs over a fact graph seeded from a built knowledge index (builderforce-memory dist + a seeded store); none is available to a plain tree scan' });
}

// ---- output ---------------------------------------------------------------------------------------------------------------
writeFileSync(join(OUT, 'findings.json'), JSON.stringify(findings, null, 1));

const seconds = ((Date.now() - started) / 1000).toFixed(1);
writeFileSync(join(OUT, 'summary.md'), renderSummary({ findings, analyzerStatus, skipped, stats, filesScanned: texts.size, seconds }));
// The parts a `--all` run merges: everything the summary needs that findings.json does not carry.
writeFileSync(join(OUT, 'meta.json'), JSON.stringify({ filesScanned: texts.size, stats, analyzerStatus, skipped }));

console.log(`scan-codebase: ${texts.size} files, ${findings.length} findings in ${seconds}s -> ${OUT}`);
for (const a of analyzerStatus) console.log(`  ${a.analyzer}: ${a.status} (${a.detail})`);
process.exit(analyzerStatus.some((a) => a.status !== 'ok') ? 1 : 0);
