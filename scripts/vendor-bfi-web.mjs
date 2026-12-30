#!/usr/bin/env node
/**
 * The vendored `bfi-web` build — `packages/bfi-web/`.
 *
 * The native `bfi` engine (`builderforce-inference`, crate `crates/bfi-web`) compiled by
 * wasm-pack for the browser: a ~50 KB JS glue, its `.d.ts` and a ~3.7 MB `.wasm` (WebGPU
 * + single-threaded CPU, stable toolchain) — and, optionally, under `threads/` the
 * THREADED CPU artifact (`crates/bfi-web/build-threads.mjs`: pinned nightly, atomics,
 * wasm-bindgen-rayon's worker pool), which a host serves as plain files and loads only on
 * a cross-origin-isolated page.
 *
 * PRD 34 §4 VENDORS it rather than installing it from npm, so the bytes live in this repo
 * and every host consumes them by `link:` (the way the built
 * `@seanhogg/builderforce-brain-ui` is consumed). A vendored binary nobody can trace is a
 * liability, so `packages/bfi-web/SOURCE.json` records the source commit and the sha256
 * of every file this script copied.
 *
 *   node scripts/vendor-bfi-web.mjs --run <id>    vendor one run on main of the inference repo's `bfi-web` workflow, or
 *                                                 of its `Release` workflow when that built bfi-web: both
 *                                                 artifacts, and the licence notices of the toolchains that
 *                                                 built them (needs `gh`, logged in). A local build cannot be
 *                                                 vendored: only the workflow makes the notices of a build
 *   node scripts/vendor-bfi-web.mjs --check       the vendored files match SOURCE.json and come from
 *                                                 the recorded run (CI)
 *   node scripts/vendor-bfi-web.mjs --check-build rebuild and compare to the vendored copy
 *                                                 (threads/ too whenever SOURCE.json records
 *                                                 a threadsBuild)
 *
 * `--check` holds EVERY file under `threads/` to SOURCE.json, and requires `threadsBuild` whenever
 * `threads/` exists.
 *
 * The CPU backend's planning constants (Rust `kv_plan`, printed by the `bfi-models`
 * example `cpu_limits`) are written to `packages/local-inference/src/bfiLimits.generated.ts`
 * on every vendor and recorded under `generated`, so the TypeScript fit cannot drift.
 *
 * The CI run builds a clean commit. The planning constants come from the sibling checkout, so `--run` needs it clean
 * (`SOURCE_INPUTS`) and at the run's commit. `--check` FAILS on a record marked `dirty`: vendored bytes must trace
 * to a commit.
 *
 * `--check` is the registered guard (api/scripts/checks.manifest.mjs): it needs no Rust,
 * so it runs everywhere. `--check-build` is the stronger, local-only proof — a fresh
 * build reproduces the vendored bytes — and needs the Rust toolchain.
 *
 * The sibling repo is `../builderforce-inference` beside this one; `BFI_REPO` overrides.
 */
import { spawnSync } from 'node:child_process';
import { copyFileSync, existsSync, mkdirSync, readFileSync, rmSync } from 'node:fs';
import { dirname, join, relative, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { collectSourceFiles } from './lib/collectSourceFiles.mjs';
import { textSha256 } from './lib/textHash.mjs';
import { diffAgainst, hashFile, noticeProblems, replaceVendored, REPOSITORY, runNotices, sourceRepository, vendorNotices, withCiRun, writeJson } from './lib/vendoredBuild.mjs';

const repoRoot = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const vendorDir = join(repoRoot, 'packages', 'bfi-web');
const sourceRecordPath = join(vendorDir, 'SOURCE.json');
const sourceRepo = resolve(process.env.BFI_REPO ?? join(repoRoot, '..', 'builderforce-inference'));
const crate = 'crates/bfi-web';
const pkgDir = join(sourceRepo, ...crate.split('/'), 'pkg');
const threadsPkgDir = join(sourceRepo, ...crate.split('/'), 'pkg-threads');
/** Where the threaded artifact lands in the vendored package. */
const THREADS_DIR = 'threads';
/** Everything the wasm is compiled from: a change in any of these makes the bytes differ
 *  from the recorded commit. */
const SOURCE_INPUTS = [
  'crates/bfi-web',
  'crates/bfi-engine',
  'crates/bfi-core',
  'crates/bfi-models',
  'crates/bfi-runtime',
  'crates/bfi-gguf',
  'Cargo.toml',
  'Cargo.lock',
  '.cargo/config.toml',
];
/** The generated TypeScript twin of the CPU planning constants. */
const LIMITS_KEY = 'packages/local-inference/src/bfiLimits.generated.ts';
const LIMITS_FILE = join(repoRoot, ...LIMITS_KEY.split('/'));

/** The wasm-pack output files that are vendored. Everything else in the package is hand-written. */
const VENDORED_FILES = ['bfi_web.js', 'bfi_web.d.ts', 'bfi_web_bg.wasm'];
const BUILD_ARGS = ['build', crate, '--target', 'web', '--release', '--out-dir', 'pkg'];

/** Every file of the threaded artifact a host serves: the glue, its types, the wasm and
 *  wasm-bindgen-rayon's worker snippet(s), relative to `dir`. */
function threadFiles(dir) {
  return [...VENDORED_FILES.filter((name) => existsSync(join(dir, name))), ...filesUnder(dir, 'snippets')];
}

/** Every file under `base/sub` (links followed, none when it is absent), as `sub/…` keys relative to `base`. */
function filesUnder(base, sub) {
  return collectSourceFiles(join(base, sub), { match: () => true, symlinks: 'follow', missingOk: true }).map((file) =>
    relative(base, file).split(sep).join('/'),
  );
}

/** Every file under `threads/` of the vendored package `dir`, as `threads/…` keys. */
const vendoredThreadFiles = (dir) => filesUnder(dir, THREADS_DIR);

function fail(message) {
  console.error(`❌  bfi-web vendor: ${message}`);
  process.exit(1);
}

function readRecord() {
  if (!existsSync(sourceRecordPath)) fail(`${sourceRecordPath} is missing — run \`node scripts/vendor-bfi-web.mjs --run <id>\`.`);
  return JSON.parse(readFileSync(sourceRecordPath, 'utf8'));
}

const source = sourceRepository(sourceRepo);
function wasmPackBuild(withThreads) {
  if (!existsSync(join(sourceRepo, ...crate.split('/')))) fail(`no ${crate} under ${sourceRepo} — set BFI_REPO to the builderforce-inference checkout.`);
  console.log(`[bfi-web] wasm-pack ${BUILD_ARGS.join(' ')}  (in ${sourceRepo})`);
  const run = spawnSync('wasm-pack', BUILD_ARGS, { cwd: sourceRepo, stdio: 'inherit', shell: process.platform === 'win32' });
  if (run.status !== 0) fail('wasm-pack build failed (is the Rust toolchain + wasm-pack installed?).');
  if (!withThreads) return;
  // The threaded artifact: its own script pins the nightly it needs.
  const threads = spawnSync('node', [join(...crate.split('/'), 'build-threads.mjs')], { cwd: sourceRepo, stdio: 'inherit' });
  if (threads.status !== 0) fail('the threaded bfi-web build failed (see crates/bfi-web/build-threads.mjs for the pinned nightly).');
}

/** The generated TypeScript module of the CPU planning constants, from Rust. */
function limitsModule() {
  const run = spawnSync('cargo', ['run', '-q', '-p', 'bfi-models', '--example', 'cpu_limits'], {
    cwd: sourceRepo,
    encoding: 'utf8',
    shell: process.platform === 'win32',
  });
  if (run.status !== 0) throw new Error(`cargo run --example cpu_limits failed:\n${run.stderr}`);
  const limits = JSON.parse(run.stdout.trim());
  const body = Object.entries(limits)
    .map(([key, value]) => `  ${key}: ${Number(value)},`)
    .join('\n');
  return [
    '// GENERATED by scripts/vendor-bfi-web.mjs from builderforce-inference',
    '// `crates/bfi-models/examples/cpu_limits.rs` (Rust `kv_plan`, the one source).',
    '// Do not edit — re-vendor. Held by `node scripts/vendor-bfi-web.mjs --check`.',
    '',
    "/** The bfi CPU backend's planning constants: the KV budget, the working set, wasm32's",
    ' *  cap, and the device-memory rule (`cpu_memory_ceiling`: min(wasm32 cap, device RAM /',
    ' *  divisor), an unreported RAM reading as `assumedDeviceMemoryBytes` on a phone and',
    ' *  `assumedDesktopMemoryBytes` on a desktop — the host decides which, `fit.ts`). */',
    'export const BFI_CPU_LIMITS = {',
    body,
    '} as const;',
    '',
  ].join('\n');
}

const args = new Set(process.argv.slice(2));

if (args.has('--check')) {
  const record = readRecord();
  const files = record.files ?? {};
  const threaded = vendoredThreadFiles(vendorDir);
  const problems = diffAgainst(vendorDir, files, [...VENDORED_FILES, ...new Set([...threaded, ...Object.keys(files).filter((n) => n.startsWith(`${THREADS_DIR}/`))])]);
  problems.push(...noticeProblems({ name: 'bfi-web', vendorDir, record, source }));
  if (threaded.length && !record.threadsBuild) problems.push('threads/ is vendored but SOURCE.json records no threadsBuild');
  // Bytes from uncommitted sources trace to no commit: re-vendor from a clean tree.
  if (record.dirty) problems.push(`SOURCE.json records a dirty build of ${record.commit ?? 'unknown'} — commit the inference changes and re-vendor`);
  if (String(record.threadsCommit ?? '').endsWith('(dirty)')) problems.push(`threads/ was built from a dirty tree (${record.threadsCommit}) — re-vendor`);
  const generated = record.generated?.[LIMITS_KEY];
  if (!existsSync(LIMITS_FILE)) problems.push(`${LIMITS_KEY}: missing`);
  else if (!generated) problems.push(`${LIMITS_KEY}: not recorded in SOURCE.json (generated)`);
  else if (hashFile(LIMITS_FILE) !== generated) problems.push(`${LIMITS_KEY}: edited by hand — re-vendor`);
  if (problems.length) {
    fail(
      `packages/bfi-web differs from SOURCE.json (${record.commit ?? 'unknown commit'}):\n  - ${problems.join('\n  - ')}\n` +
        '   Re-vendor with `node scripts/vendor-bfi-web.mjs --run <id>` instead of editing the build by hand.',
    );
  }
  console.log(
    `✅  bfi-web vendor: ${Object.keys(files).length} file(s) + ${LIMITS_KEY} match SOURCE.json (${record.repository}@${String(record.commit).slice(0, 7)}).`,
  );
  process.exit(0);
}

if (args.has('--check-build')) {
  const withThreads = Boolean(readRecord().threadsBuild);
  wasmPackBuild(withThreads);
  const fresh = {
    ...Object.fromEntries(VENDORED_FILES.filter((name) => existsSync(join(pkgDir, name))).map((name) => [name, hashFile(join(pkgDir, name))])),
    ...(withThreads
      ? Object.fromEntries(threadFiles(threadsPkgDir).map((name) => [`${THREADS_DIR}/${name}`, hashFile(join(threadsPkgDir, ...name.split('/')))]))
      : {}),
  };
  const problems = diffAgainst(vendorDir, fresh, Object.keys(fresh));
  if (problems.length) fail(`the vendored copy is not what ${crate} builds today:\n  - ${problems.join('\n  - ')}`);
  console.log('✅  bfi-web vendor: a fresh wasm-pack build reproduces the vendored files.');
  process.exit(0);
}

/** Vendors the artifacts of one run; throws before the package changes when one is missing. */
function vendorRun({ dir, run, commit }) {
  const [pkg, pkgThreads] = ['pkg', 'pkg-threads'].map((name) => join(dir, 'bfi-web', name));
  for (const file of [...VENDORED_FILES, 'package.json']) if (!existsSync(join(pkg, file))) throw new Error(`run ${run} has no pkg/${file}`);
  const threaded = threadFiles(pkgThreads);
  if (!threaded.includes('bfi_web_bg.wasm')) throw new Error(`run ${run} has no pkg-threads/bfi_web_bg.wasm`);
  const notices = runNotices(dir, ['web']);
  const state = source.state(SOURCE_INPUTS);
  if (state.commit !== commit || state.dirty) {
    throw new Error(`run ${run} is of ${commit}, but ${sourceRepo} is at ${state.commit || 'no commit'}${state.dirty ? ' with uncommitted changes' : ''}: check out the run's commit, or set BFI_REPO`);
  }
  const license = source.committed('LICENSE', commit);
  const limits = limitsModule();
  // The version follows the crate's; everything else in the manifest is ours.
  const { version } = JSON.parse(readFileSync(join(pkg, 'package.json'), 'utf8'));

  replaceVendored(vendorDir, (staged) => {
    for (const name of VENDORED_FILES) copyFileSync(join(pkg, name), join(staged, name));
    rmSync(join(staged, THREADS_DIR), { recursive: true, force: true });
    for (const name of threaded) {
      const to = join(staged, THREADS_DIR, ...name.split('/'));
      mkdirSync(dirname(to), { recursive: true });
      copyFileSync(join(pkgThreads, ...name.split('/')), to);
    }
    writeJson(join(staged, 'package.json'), { ...JSON.parse(readFileSync(join(staged, 'package.json'), 'utf8')), version });
    writeJson(join(staged, 'SOURCE.json'), {
      repository: REPOSITORY,
      crate,
      commit,
      run,
      version,
      build: `wasm-pack ${BUILD_ARGS.join(' ')}`,
      threadsBuild: `node ${crate}/build-threads.mjs`,
      threadsCommit: commit,
      files: Object.fromEntries([...VENDORED_FILES, ...vendoredThreadFiles(staged)].map((name) => [name, hashFile(join(staged, ...name.split('/')))])),
      ...vendorNotices({ vendorDir: staged, license, notices }),
      generated: { [LIMITS_KEY]: textSha256(limits) },
    });
  }, { [LIMITS_FILE]: limits });
  console.log(`[bfi-web] vendored ${VENDORED_FILES.join(', ')} + ${threaded.length} threads/ file(s) from run ${run} (${commit.slice(0, 7)}) → packages/bfi-web`);
}

try {
  const argv = process.argv.slice(2);
  withCiRun({ id: args.has('--run') ? argv[argv.indexOf('--run') + 1] : undefined, workflow: 'bfi-web', artifacts: ['bfi-web', 'notices-web'] }, vendorRun);
} catch (error) {
  fail(error.message);
}
