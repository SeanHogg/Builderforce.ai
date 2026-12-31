#!/usr/bin/env node
/**
 * The vendored `bfi-node` build — `packages/bfi-node/`.
 *
 * The native `bfi` engine as a native Node addon (`builderforce-inference`, crate
 * `crates/bfi-node`, napi-rs over `bfi-engine`): the JS face (`index.js` + `index.d.ts`)
 * and one prebuilt `bfi_node.<platform>-<arch>.node` per platform. The editor's
 * extension host runs it (`clients/vscode/src/hostBfi/nativeEngine.ts`) — native wgpu on
 * Vulkan (Metal on macOS), or every CPU core — and falls back to the vendored wasm where no
 * addon ships.
 *
 * Vendored like `bfi-web` (PRD 34 §4): the bytes live in this repo and trace to a commit. One run on main of the
 * inference repo's `bfi-node` workflow, or of its `Release` workflow when that built bfi-node, gives everything: every platform's addon, and the licence notices of the
 * toolchain that built it. SOURCE.json records that run, its commit and the sha256 of every file. The JS face is the
 * one of that commit, and an addon whose build stamp names another commit is refused: the two only work together. So is
 * a pair with different interface numbers (`lib/bfiNodeInterface.mjs`).
 *
 *   node scripts/vendor-bfi-node.mjs --run <id>   vendor that CI run (needs `gh`, logged in). A local build cannot be
 *                                                 vendored: only the workflow makes the notices that belong to a build
 *   node scripts/vendor-bfi-node.mjs --check      the vendored files match SOURCE.json and each one
 *                                                 comes from the recorded run (CI)
 *
 * The sibling repo is `../builderforce-inference` beside this one; `BFI_REPO` overrides.
 */
import { copyFileSync, existsSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { ADDON_SOURCE, interfaceProblems, loadPair, requireOneInterface } from './lib/bfiNodeInterface.mjs';
import { addonFileName, addonTagOf, assertAddonFile } from './lib/nativeAddonFormat.mjs';
import { artifactKeys, diffAgainst, hashFile, mixedBuildProblems, noticeProblems, replaceVendored, REPOSITORY, requireStamp, runNotices, sourceRepository, vendorNotices, withCiRun, writeJson } from './lib/vendoredBuild.mjs';

const repoRoot = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const vendorDir = join(repoRoot, 'packages', 'bfi-node');
const sourceRecordPath = join(vendorDir, 'SOURCE.json');
const sourceRepo = resolve(process.env.BFI_REPO ?? join(repoRoot, '..', 'builderforce-inference'));
const crate = 'crates/bfi-node';
/** The JS face, copied as it is at the run's commit. */
const FACE_FILES = ['index.js', 'index.d.ts'];
const source = sourceRepository(sourceRepo);

function fail(message) {
  console.error(`❌  bfi-node vendor: ${message}`);
  process.exit(1);
}

const readRecord = () => (existsSync(sourceRecordPath) ? JSON.parse(readFileSync(sourceRecordPath, 'utf8')) : {});
const addonsIn = (dir) => readdirSync(dir).filter((name) => addonTagOf(name));
/** The addon file name of a SOURCE.json `<platform>-<arch>` key — the package's own naming. */
const fileOf = (key) => addonFileName(...key.split('-'));
/** Fails the run when an addon is not the format and CPU its own name claims. */
function checkFormat(file) {
  try {
    assertAddonFile(file);
  } catch (error) {
    fail(error.message);
  }
}

/** This machine's addon at `addonFile`, loaded by `indexFile`: its mismatch, if any. One that cannot load here for another reason is only told. */
function mismatchHere(indexFile, addonFile) {
  if (!existsSync(addonFile)) return undefined;
  const { mismatch, unloaded } = loadPair(indexFile, addonFile);
  if (unloaded) console.warn(`bfi-node vendor: ${addonFile} does not load on this machine, so its interface was not asked: ${unloaded}`);
  return mismatch;
}

const args = process.argv.slice(2);

if (args.includes('--check')) {
  if (!existsSync(sourceRecordPath)) fail(`${sourceRecordPath} is missing — run \`node scripts/vendor-bfi-node.mjs --run <id>\`.`);
  const record = readRecord();
  const addons = addonsIn(vendorDir);
  for (const name of addons) checkFormat(join(vendorDir, name));
  const expected = {
    ...(record.files ?? {}),
    ...Object.fromEntries(Object.entries(record.platforms ?? {}).map(([platform, p]) => [fileOf(platform), p.sha256])),
  };
  const problems = diffAgainst(vendorDir, expected, [...FACE_FILES, ...new Set([...addons, ...Object.keys(record.platforms ?? {}).map(fileOf)])]);
  problems.push(...noticeProblems({ name: 'bfi-node', vendorDir, record, source }), ...mixedBuildProblems(record));
  // A missing index.js is already a problem above.
  const index = join(vendorDir, 'index.js');
  if (existsSync(index)) {
    problems.push(...interfaceProblems({ indexJs: readFileSync(index, 'utf8'), record }));
    const mismatch = mismatchHere(index, join(vendorDir, addonFileName()));
    if (mismatch) problems.push(mismatch);
  }
  if (record.dirty) problems.push(`the JS face was vendored from a dirty tree (${record.commit}) — commit the inference changes and re-vendor`);
  for (const [platform, p] of Object.entries(record.platforms ?? {})) {
    if (p.dirty) problems.push(`${fileOf(platform)} was built from a dirty tree (${p.commit}) — re-vendor it from a clean one`);
  }
  if (problems.length) fail(`packages/bfi-node differs from SOURCE.json:\n  - ${problems.join('\n  - ')}`);
  console.log(`✅  bfi-node vendor: the JS face + ${addons.length} platform addon(s) match SOURCE.json (${record.repository}@${String(record.commit).slice(0, 7)}).`);
  process.exit(0);
}

/** Vendors the artifacts of one run; throws before the package changes when one is missing or not from its commit. */
function vendorRun({ dir, run, commit }) {
  const platforms = artifactKeys(dir, 'bfi-node-');
  const lost = Object.keys(readRecord().platforms ?? {}).filter((platform) => !platforms.includes(platform));
  if (!platforms.length || lost.length) throw new Error(`run ${run} has no addon for ${lost.join(', ') || 'any platform'}`);
  const addons = platforms.map((platform) => {
    const from = join(dir, `bfi-node-${platform}`, fileOf(platform));
    const stampFile = join(dir, `bfi-node-${platform}`, `.bfi-build-stamp.${platform}.json`);
    if (!existsSync(from) || !existsSync(stampFile)) throw new Error(`bfi-node-${platform} lacks the addon or its build stamp`);
    const stamp = JSON.parse(readFileSync(stampFile, 'utf8'));
    requireStamp(fileOf(platform), stamp, { run, commit });
    assertAddonFile(from);
    return { platform, from };
  });
  const notices = runNotices(dir, platforms);
  const atCommit = (name) => {
    const text = source.committed(name, commit);
    if (text === null) throw new Error(`${sourceRepo} has no ${name} at ${commit}: fetch that commit there, or set BFI_REPO`);
    return text;
  };
  const face = FACE_FILES.map((name) => [name, atCommit(`${crate}/${name}`)]);
  const shared = requireOneInterface({ indexJs: atCommit(`${crate}/index.js`), libRs: atCommit(`${crate}/${ADDON_SOURCE}`), commit });
  const { version } = JSON.parse(atCommit(`${crate}/package.json`));
  const license = atCommit('LICENSE');

  replaceVendored(vendorDir, (staged) => {
    for (const [name, text] of face) writeFileSync(join(staged, name), text);
    const here = addons.find(({ from }) => from.endsWith(addonFileName()));
    const mismatch = here && mismatchHere(join(staged, 'index.js'), here.from);
    if (mismatch) throw new Error(mismatch);
    for (const { platform, from } of addons) copyFileSync(from, join(staged, fileOf(platform)));
    writeJson(join(staged, 'package.json'), { ...JSON.parse(readFileSync(join(staged, 'package.json'), 'utf8')), version });
    writeJson(join(staged, 'SOURCE.json'), {
      repository: REPOSITORY,
      crate,
      commit,
      run,
      version,
      interface: shared,
      build: `node ${crate}/build.mjs [--target <rust triple>]`,
      files: Object.fromEntries(FACE_FILES.map((name) => [name, hashFile(join(staged, name))])),
      ...vendorNotices({ vendorDir: staged, license, notices }),
      platforms: Object.fromEntries(platforms.map((platform) => [platform, { commit, run, sha256: hashFile(join(staged, fileOf(platform))) }])),
    });
  });
  console.log(`[bfi-node] vendored the JS face + ${platforms.join(', ')} from run ${run} (${commit.slice(0, 7)}) → packages/bfi-node`);
}

try {
  const id = args[args.indexOf('--run') + 1];
  withCiRun({ id: args.includes('--run') ? id : undefined, workflow: 'bfi-node', artifacts: ['bfi-node-*', 'notices-*-*'] }, vendorRun);
} catch (error) {
  fail(error.message);
}
