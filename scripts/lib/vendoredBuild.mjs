/**
 * What every VENDORED engine build shares (PRD 34 §4: `packages/bfi-web`, the wasm, and
 * `packages/bfi-node`, the native addon). Each is copied from ONE CI run of
 * `builderforce-inference`, binaries and licence notices together, and its SOURCE.json records
 * that run, its commit and the sha256 of every file. Each script keeps only what is its own
 * (which artifacts, which files).
 *
 * The notices come from the run and nowhere else: a build adds the notices of the Rust standard
 * library its toolchain linked, so the file in the repository is not the one for the binaries.
 */
import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { cpSync, existsSync, mkdtempSync, readFileSync, readdirSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { isDeepStrictEqual } from 'node:util';
import { NOTICES, vendoredNotices } from './bfiNotices.mjs';
import { foldLineEndings, textSha256 } from './textHash.mjs';

export const REPOSITORY = 'SeanHogg/builderforce-inference';

/** Binary outputs, hashed byte for byte; everything else is text. */
const BINARY = /\.(wasm|node)$/;

/**
 * sha256 of a file, with CRLF folded to LF for the text files — the builds emit LF, and a
 * Windows checkout under `core.autocrlf` must not read as drift (each vendored package's
 * `.gitattributes` already pins the bytes; this is the belt to that brace).
 */
export function hashFile(file) {
  const bytes = readFileSync(file);
  return BINARY.test(file) ? createHash('sha256').update(bytes).digest('hex') : textSha256(bytes.toString('utf8'));
}

export const writeJson = (file, value) => writeFileSync(file, `${JSON.stringify(value, null, 2)}\n`);

/** Problems with the files `names` in `dir` against `expected` (name → sha256). */
export function diffAgainst(dir, expected, names) {
  const problems = [];
  for (const name of names) {
    const file = join(dir, ...name.split('/'));
    if (!existsSync(file)) {
      problems.push(`${name}: missing`);
      continue;
    }
    if (!expected[name]) {
      problems.push(`${name}: not recorded in SOURCE.json`);
      continue;
    }
    const actual = hashFile(file);
    if (actual !== expected[name]) problems.push(`${name}: sha256 ${actual.slice(0, 12)}… ≠ recorded ${expected[name].slice(0, 12)}…`);
  }
  return problems;
}

/** The sibling inference checkout: git queries against it. */
export function sourceRepository(sourceRepo) {
  const git = (args) => {
    const run = spawnSync('git', ['-C', sourceRepo, ...args], { encoding: 'utf8' });
    return run.status === 0 ? run.stdout.trim() : '';
  };
  return {
    git,
    /** A file's text at `commit`, `null` when there is no checkout, no such commit or no such file. */
    committed: (name, commit = 'HEAD') => {
      const run = spawnSync('git', ['-C', sourceRepo, 'show', `${commit}:${name}`], { encoding: 'utf8', maxBuffer: 1 << 26 });
      return run.status === 0 ? run.stdout : null;
    },
    /** HEAD, and whether any of `inputs` (paths in the checkout) differs from it. */
    state: (inputs) => ({ commit: git(['rev-parse', 'HEAD']), dirty: git(['status', '--porcelain', '--', ...inputs]) !== '' }),
  };
}

function ghCli(args) {
  const run = spawnSync('gh', args, { encoding: 'utf8', maxBuffer: 1 << 26 });
  if (run.error) throw new Error(`cannot run gh: ${run.error.message}`);
  if (run.status !== 0) throw new Error(`gh ${args.slice(0, 3).join(' ')} failed: ${run.stderr.trim()}`);
  return run.stdout;
}

/**
 * Calls `use({ dir, run, commit })` with the artifacts of one CI run in subfolders of `dir`, which is removed
 * afterwards. All come from that run, in one download. Throws unless it is a successful run of `workflow` on main.
 *
 * @param {object} options
 * @param {string | undefined} options.id   The run id.
 * @param {string} options.workflow         The workflow's name.
 * @param {string[]} options.artifacts      Name patterns to download.
 * @param {(args: string[]) => string} [gh] The gh CLI, replaced in tests.
 */
export function withCiRun({ id, workflow, artifacts }, use, gh = ghCli) {
  if (!/^\d+$/.test(id ?? '')) throw new Error(`--run needs the id of a ${workflow} run of ${REPOSITORY}`);
  const { workflowName, conclusion, headSha, headBranch } = JSON.parse(gh(['run', 'view', id, '-R', REPOSITORY, '--json', 'workflowName,conclusion,headSha,headBranch']));
  if (workflowName !== workflow) throw new Error(`run ${id} is a run of ${workflowName}, not of ${workflow}`);
  if (headBranch !== 'main') throw new Error(`run ${id} built the branch ${headBranch}: only a run on main can be vendored`);
  if (conclusion !== 'success') throw new Error(`run ${id} did not succeed (${conclusion || 'not finished'})`);
  const dir = mkdtempSync(join(tmpdir(), 'bfi-vendor-'));
  try {
    gh(['run', 'download', id, '-R', REPOSITORY, '-D', dir, ...artifacts.flatMap((pattern) => ['-p', pattern])]);
    return use({ dir, run: Number(id), commit: headSha });
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

/** The folder a vendoring works in, beside the package; a crash leaves it behind (`packages/.vendoring-*` is ignored by git). */
const WORK_PREFIX = '.vendoring-';

/** Throws, naming it, when an earlier vendoring left its folder in `parent`: it can hold the only copy of a package. */
function refuseLeftovers(parent) {
  const left = readdirSync(parent).filter((name) => name.startsWith(WORK_PREFIX)).map((name) => join(parent, name));
  if (!left.length) return;
  throw new Error(
    `an earlier vendoring was interrupted (or one is running) and left ${left.join(', ')}. ` +
      'If a package is missing, move the `old` folder in there back to its place; compare the packages and generated files with git; then delete the leftover and run this again',
  );
}

/**
 * Replaces the vendored package as a whole: `write(staged)` changes a copy beside `vendorDir`, which then takes its
 * place by a rename. `outside` ({file: text}) holds the generated files elsewhere that belong to it. On any error, a
 * file that Windows has locked being the likely one, the package goes back first and then those files; whatever could
 * not be put back is named in the error with its cause. `writeText` is replaced in tests only.
 */
export function replaceVendored(vendorDir, write, outside = {}, writeText = writeFileSync) {
  refuseLeftovers(dirname(vendorDir));
  const work = mkdtempSync(join(dirname(vendorDir), WORK_PREFIX));
  const [staged, old] = [join(work, 'new'), join(work, 'old')];
  const before = new Map();
  try {
    cpSync(vendorDir, staged, { recursive: true, verbatimSymlinks: true });
    write(staged);
    renameSync(vendorDir, old);
    for (const [file, text] of Object.entries(outside)) {
      before.set(file, existsSync(file) ? readFileSync(file) : null);
      writeText(file, text);
    }
    renameSync(staged, vendorDir);
  } catch (error) {
    const failures = [];
    const restore = (what, undo) => {
      try {
        undo();
      } catch (cause) {
        failures.push(new Error(`${what}: ${cause.message}`, { cause }));
      }
    };
    if (existsSync(old)) restore(`${vendorDir} is still in ${old}, move it back`, () => renameSync(old, vendorDir));
    for (const [file, bytes] of before) {
      restore(`${file} was not restored`, () => (bytes === null ? rmSync(file, { force: true }) : writeText(file, bytes)));
    }
    if (!failures.length) throw new Error(`nothing was vendored, ${vendorDir} is as it was: ${error.message}`, { cause: error });
    const all = [error, ...failures];
    throw new AggregateError(all, `the vendoring failed and was not fully undone:\n  - ${all.map((e) => e.message).join('\n  - ')}`, { cause: error });
  } finally {
    // Never delete the only copy: when the old package could not be put back, it stays in `work`.
    if (existsSync(vendorDir)) {
      try {
        rmSync(work, { recursive: true, force: true, maxRetries: 3 });
      } catch (error) {
        console.error(`${work} is no longer needed but could not be deleted (${error.message}): delete it before the next vendoring`);
      }
    }
  }
}

/** The lines around the standard library section, as builderforce-inference's scripts/rust-std-notices.mjs writes them. */
export const STD_BEGIN = '[[ begin: Rust standard library notices ]]';
export const STD_END = '[[ end: Rust standard library notices ]]';

/** `{rest, section}` of a notices file. Throws unless it has one begin marker and one end marker after it. */
export function splitStd(notices) {
  const lines = foldLineEndings(notices).split('\n');
  const at = (marker) => lines.flatMap((line, i) => (line === marker ? [i] : []));
  const [begins, ends] = [at(STD_BEGIN), at(STD_END)];
  if (begins.length !== 1 || ends.length !== 1 || ends[0] < begins[0]) {
    throw new Error(`needs one begin and one end marker of the Rust standard library section, in that order; found ${begins.length} and ${ends.length}`);
  }
  return {
    rest: [...lines.slice(0, begins[0]), ...lines.slice(ends[0] + 1)].join('\n').trimEnd(),
    section: lines.slice(begins[0], ends[0] + 1).join('\n'),
  };
}

/**
 * The notices that go with a run's binaries, from its `notices-<key>` artifacts: file name → text. One file when they
 * are identical; else one per key, `THIRD_PARTY_NOTICES.<key>`, because each binary needs its own toolchain's.
 *
 * @param {string} dir     The downloaded artifacts, one subfolder each.
 * @param {string[]} keys  The platforms of the binaries, or `web`.
 */
export function runNotices(dir, keys) {
  const found = keys.map((key) => {
    const file = join(dir, `notices-${key}`, NOTICES);
    if (!existsSync(file)) throw new Error(`the run has no notices-${key} artifact, and its binary cannot ship without it`);
    const text = foldLineEndings(readFileSync(file, 'utf8'));
    try {
      return { key, text, rest: splitStd(text).rest };
    } catch (error) {
      throw new Error(`notices-${key}: ${error.message}`);
    }
  });
  const other = found.find(({ rest }) => rest !== found[0].rest);
  if (other) throw new Error(`notices-${found[0].key} and notices-${other.key} differ outside the standard library section, so they are not from one commit`);
  if (found.every(({ text }) => text === found[0].text)) return { [NOTICES]: found[0].text };
  return Object.fromEntries(found.map(({ key, text }) => [`${NOTICES}.${key}`, text]));
}

/**
 * Replaces the vendored notices and returns their part of SOURCE.json: `notices` (name → sha256) and `stdNotices`
 * (name → sha256 of the marked section). LICENSE is the one of the run's commit.
 */
export function vendorNotices({ vendorDir, license, notices }) {
  if (license === null) throw new Error("the inference checkout does not have the run's commit: fetch it, or set BFI_REPO");
  for (const name of vendoredNotices(vendorDir)) rmSync(join(vendorDir, name));
  const files = { LICENSE: license, ...notices };
  for (const [name, text] of Object.entries(files)) writeFileSync(join(vendorDir, name), foldLineEndings(text));
  return {
    notices: Object.fromEntries(Object.keys(files).map((name) => [name, hashFile(join(vendorDir, name))])),
    stdNotices: Object.fromEntries(Object.entries(notices).map(([name, text]) => [name, textSha256(splitStd(text).section)])),
  };
}

const OLD_NOTICES = {
  LICENSE: '15a9fcb4b73240d97f28c505842dff8112669d38355e15bf8a2cb0ba98e56fc8',
  [NOTICES]: '2f7771478ea2dd39d126cbadfab785e6e7fc4648ecbd2f5bce53c57b6db35d16',
};
const NODE_RUN_COMMIT = '2b4378558bff0265ce2ca205af8513d70fd26ca0';

/**
 * TEMPORARY, OWN-G037: the builds vendored before CI added the standard library notices. Their notices have no marked
 * section and are older than the sibling's, and `--check` accepts that for exactly these binaries with exactly these
 * notices: each entry is what SOURCE.json records, word for word. `run` is the CI run an addon is byte-identical to. The
 * win32-x64 addon and the wasm have none: they were built locally, so their origin has no CI run and only their hash
 * names them.
 * The next vendoring records its run: `--check` and vendoredBuild.test.mjs then fail until the package's entry is deleted.
 */
export const BEFORE_STD_NOTICES = {
  'bfi-node': {
    commit: '31c465b15065f2d049bc2220493f0dc1711b6dcf',
    files: {
      'index.js': 'c4aafadf908067dccb8da029603032c396f1d08cb1e7ded51c961f8c117d7484',
      'index.d.ts': '0f2bacab39c6936d59720b97369845ea087d65fb138a4182b8c351c51dc8885e',
    },
    notices: OLD_NOTICES,
    platforms: {
      'darwin-arm64': { commit: NODE_RUN_COMMIT, run: 40118382379, sha256: 'a138628a8022aaa8e4cc120ee6fc1ba0d80678b0ac68350ef9b3a633c2142a2f' },
      'darwin-x64': { commit: NODE_RUN_COMMIT, run: 40118382379, sha256: '7eb40ff43965e37b10845f42b151b354e64695f459d542d2c481c516d290b763' },
      'linux-x64': { commit: NODE_RUN_COMMIT, run: 40118382379, sha256: 'bc7b6908328f64bb2d191e5b612aeee817d7e61e417396a7a0b9e1a7e61a2345' },
      'win32-x64': { commit: '31c465b15065f2d049bc2220493f0dc1711b6dcf', sha256: 'a0208f22a297e710690a1a293e1e22f0b9292bf959869fef7030b3578c2d36af' },
    },
  },
  'bfi-web': {
    commit: 'e88f94a4ad9047a6377c5d6a503280b5297db0e2',
    threadsCommit: 'e88f94a4ad9047a6377c5d6a503280b5297db0e2',
    files: {
      'bfi_web.js': 'e66c815d36de3edb65e23be61733c1567d9f8d9830425e91be2735c6e42f0508',
      'bfi_web.d.ts': 'df6a19ef9d2a7d3dc67daedc3755deaad5aac449c52a14b68c63fa731f6255e6',
      'bfi_web_bg.wasm': 'cc6200f3210d37462ae881081238fa8943f78152fccaa50141d911ebdf7934cd',
      'threads/bfi_web.d.ts': '52b634d7e1a0afb2b5a30e37c9cb0ac94d1f8c72ffcdefbfe612cf41d3912ecd',
      'threads/bfi_web.js': '7643da45980e1f5a1686bf5fd75a080c4db0c4b9424c970fec2e990b793d42f0',
      'threads/bfi_web_bg.wasm': '2d20dde0dbea4e6f7ce78cf3d379acd93d62fd0b7386bf5d593be95ed6428209',
      'threads/snippets/wasm-bindgen-rayon-38edf6e439f6d70d/src/workerHelpers.js': 'ea9b3e16cef0500d99d5aed177f72e7dc84762e78fa915c628f7aa460cd26ea0',
      'threads/snippets/wasm-bindgen-rayon-38edf6e439f6d70d/src/workerHelpers.no-bundler.js': '91c38c810291e74887036a1eb1a0d599c3af5cb2cb28b62e396e27e661e21228',
    },
    notices: OLD_NOTICES,
  },
};

/** Whether `record` is exactly the build that `entry` accepts: every part that `entry` names is equal, and it has no run of its own. */
export const isExcepted = (record, entry) => Boolean(entry) && !('run' in record) && Object.keys(entry).every((key) => isDeepStrictEqual(record[key], entry[key]));

/**
 * `--check`: problems with the vendored notices. Every file has its recorded hash and its marked section the hash of
 * the section the run made; what is around the section is compared with the sibling checkout, when there is one.
 *
 * @param {object} options
 * @param {string} options.name       The package (`bfi-node`), which picks the entry of `exceptions`.
 * @param {string} options.vendorDir
 * @param {object} options.record     SOURCE.json.
 * @param {{ committed: (name: string) => string | null }} options.source
 */
export function noticeProblems({ name, vendorDir, record, source }, exceptions = BEFORE_STD_NOTICES) {
  const recorded = record.notices ?? {};
  const present = vendoredNotices(vendorDir);
  const problems = diffAgainst(vendorDir, recorded, [...new Set(['LICENSE', ...(present.length ? present : [NOTICES]), ...Object.keys(recorded)])]);
  const upstream = (file) => source.committed(file);
  const compare = (file, text, original) => {
    if (original !== null && foldLineEndings(text).trimEnd() !== foldLineEndings(original).trimEnd()) problems.push(`${file}: differs from the one in builderforce-inference; vendor a newer run`);
  };
  if (existsSync(join(vendorDir, 'LICENSE'))) compare('LICENSE', readFileSync(join(vendorDir, 'LICENSE'), 'utf8'), upstream('LICENSE'));

  const entry = exceptions[name];
  if (isExcepted(record, entry)) return problems;
  if (entry) problems.push(`SOURCE.json is no longer the build that BEFORE_STD_NOTICES accepts: delete its ${name} entry in scripts/lib/vendoredBuild.mjs (OWN-G037)`);
  if (!Number.isInteger(record.run)) problems.push('SOURCE.json records no CI run');
  for (const file of present) {
    try {
      const { rest, section } = splitStd(readFileSync(join(vendorDir, file), 'utf8'));
      if (textSha256(section) !== record.stdNotices?.[file]) problems.push(`${file}: the Rust standard library section is not the one of the recorded run`);
      compare(file, rest, upstream(NOTICES));
    } catch (error) {
      problems.push(`${file}: ${error.message}`);
    }
  }
  return problems;
}

/**
 * Throws unless the build stamp beside the binary `name` is of the run's own commit. The addon and the JS face that
 * loads it must be from one build, and the face is taken at `commit`.
 */
export function requireStamp(name, stamp, { run, commit }) {
  if (stamp.commit !== commit || stamp.dirty !== false) throw new Error(`${name} was built from ${stamp.commit}${stamp.dirty === false ? '' : ' (dirty)'}, but run ${run} is of ${commit}: index.js and every addon must come from one build`);
}

/** `--check`: the addons of a SOURCE.json that are not from the run and commit of its JS face. */
export function mixedBuildProblems(record, exception = BEFORE_STD_NOTICES['bfi-node']) {
  if (isExcepted(record, exception)) return [];
  return Object.entries(record.platforms ?? {})
    .filter(([, build]) => build.commit !== record.commit || build.run !== record.run)
    .map(([platform, build]) => `the ${platform} addon is from run ${build.run} (${build.commit}), but index.js is from run ${record.run} (${record.commit}): vendor both from one run`);
}

/** The artifact folders of `dir` that `prefix` starts, without it: `bfi-node-linux-x64` → `linux-x64`. */
export const artifactKeys = (dir, prefix) => readdirSync(dir).filter((name) => name.startsWith(prefix)).map((name) => name.slice(prefix.length)).sort();
