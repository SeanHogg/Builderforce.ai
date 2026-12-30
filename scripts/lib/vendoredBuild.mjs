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

/** The workflow that publishes to npm (release.yml). It calls the build workflow of each package it has to release, as a job of the same name. */
const RELEASE_WORKFLOW = 'Release';

/**
 * Calls `use({ dir, run, commit })` with the artifacts of one CI run in subfolders of `dir`, which is removed
 * afterwards. All come from that run, in one download. Throws unless it is a successful run on main of `workflow`,
 * or of the release workflow with `workflow` built in it.
 *
 * @param {object} options
 * @param {string | undefined} options.id   The run id.
 * @param {string} options.workflow         The build workflow's name.
 * @param {string[]} options.artifacts      Name patterns to download.
 * @param {(args: string[]) => string} [gh] The gh CLI, replaced in tests.
 */
export function withCiRun({ id, workflow, artifacts }, use, gh = ghCli) {
  if (!/^\d+$/.test(id ?? '')) throw new Error(`--run needs the id of a ${workflow} or ${RELEASE_WORKFLOW} run of ${REPOSITORY}`);
  if (workflow !== 'bfi-node' && workflow !== 'bfi-web') throw new Error(`unknown build ${workflow}`);
  const info = JSON.parse(gh(['api', `repos/${REPOSITORY}/actions/runs/${id}`]));
  const { name: workflowName, path, conclusion, head_sha: headSha, head_branch: headBranch } = info;
  if (workflowName !== workflow && workflowName !== RELEASE_WORKFLOW) throw new Error(`run ${id} is a run of ${workflowName}, not of ${workflow} or Release`);
  const file = workflowName === RELEASE_WORKFLOW ? 'release' : workflow;
  if (path !== `.github/workflows/${file}.yml`) throw new Error(`run ${id} has unexpected workflow path ${path}`);
  if (info.head_repository?.full_name !== REPOSITORY || !['push', 'workflow_dispatch'].includes(info.event)) {
    throw new Error(`run ${id} must be a push or dispatch from ${REPOSITORY}`);
  }
  if (!/^[0-9a-f]{40}$/.test(headSha)) throw new Error(`run ${id} has no valid commit`);
  if (headBranch !== 'main') throw new Error(`run ${id} built the branch ${headBranch}: only a run on main can be vendored`);
  if (conclusion !== 'success') throw new Error(`run ${id} did not succeed (${conclusion || 'not finished'})`);
  // GitHub names a job of a called workflow `<calling job> / <job>`; a call that was skipped is just `<calling job>`.
  if (workflowName === RELEASE_WORKFLOW) {
    const { jobs } = JSON.parse(gh(['api', `repos/${REPOSITORY}/actions/runs/${id}/jobs?per_page=100`]));
    if (!jobs.some(({ name, conclusion }) => name.startsWith(`${workflow} / `) && conclusion === 'success')) {
      throw new Error(`run ${id} of ${RELEASE_WORKFLOW} did not build ${workflow}: use a run that did, or dispatch ${workflow} on main`);
    }
  }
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

/**
 * `--check`: problems with the vendored notices. Every file has its recorded hash and its marked section the hash of
 * the section the run made; what is around the section is compared with the sibling checkout, when there is one.
 *
 * @param {object} options
 * @param {string} options.vendorDir
 * @param {object} options.record     SOURCE.json.
 * @param {{ committed: (name: string) => string | null }} options.source
 */
export function noticeProblems({ vendorDir, record, source }) {
  const recorded = record.notices ?? {};
  const present = vendoredNotices(vendorDir);
  const problems = diffAgainst(vendorDir, recorded, [...new Set(['LICENSE', ...(present.length ? present : [NOTICES]), ...Object.keys(recorded)])]);
  const upstream = (file) => source.committed(file);
  const compare = (file, text, original) => {
    if (original !== null && foldLineEndings(text).trimEnd() !== foldLineEndings(original).trimEnd()) problems.push(`${file}: differs from the one in builderforce-inference; vendor a newer run`);
  };
  if (existsSync(join(vendorDir, 'LICENSE'))) compare('LICENSE', readFileSync(join(vendorDir, 'LICENSE'), 'utf8'), upstream('LICENSE'));

  if (!Number.isSafeInteger(record.run) || record.run <= 0) problems.push('SOURCE.json records no CI run');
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
export function mixedBuildProblems(record) {
  return Object.entries(record.platforms ?? {})
    .filter(([, build]) => build.commit !== record.commit || build.run !== record.run)
    .map(([platform, build]) => `the ${platform} addon is from run ${build.run} (${build.commit}), but index.js is from run ${record.run} (${record.commit}): vendor both from one run`);
}

/** The artifact folders of `dir` that `prefix` starts, without it: `bfi-node-linux-x64` → `linux-x64`. */
export const artifactKeys = (dir, prefix) => readdirSync(dir).filter((name) => name.startsWith(prefix)).map((name) => name.slice(prefix.length)).sort();
