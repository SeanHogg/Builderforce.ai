/**
 * check:tests-unchanged — PRD 35 §5.1, ENFORCED.
 *
 * §5.1 forbids editing a test to fit new code: the only allowed change to a test file is an import that moved from a deleted module
 * to its replacement, plus the `vi.mock` path that follows it. Everything else (a changed input, fixture or expected value, a
 * deleted test, a new `.skip`/`.only`/`.todo`/`it.fails`, a loosened matcher, a lower case count) invalidates the oracle unless the
 * planning model approved it. Each approval is an entry in `tests-unchanged.approved.mjs` (file, what changed, why, who approved).
 *
 * The work is on main, so there is no branch to diff. Three things are checked:
 *
 *   1. EDITED: a pre-existing file of the program's ORACLE that differs between BASE and the working tree (commits since BASE and
 *      uncommitted edits alike). The oracle is scoped by PATH, never by commit subject, so a change committed as "Fixes" is seen:
 *      every file in `packages/brain-embedded/src/run/parity/oracle.files.txt` (as at BASE or now, so dropping a line frees nothing), the
 *      packages/agent-run tests, the kernel's own tests, the agent-runtime run tests, the conformance tests, the Brain parity directory
 *      and the list itself (see `lib/oracleScope.mjs`). The base is the merge base of BASE and HEAD. Parity snapshots must match exactly.
 *      A test outside that set is ordinary feature work and is not examined. BASE defaults to `origin/main` (what has not been pushed), or `HEAD` where that is not readable; CI sets `AGENT_RUN_BASE` to the push's own `before` commit, because
 *      on a pushed main `origin/main` IS `HEAD`. The body is compared with BASE's after imports and `vi.mock` paths are normalised
 *      away. A deleted file is a failure unless approved. A file moved along `MOVED_PREFIXES` (`brain-embedded/` -> `packages/brain-embedded/`)
 *      is NOT a deletion: BASE's content at the old path is compared with the current content at the new path by the same rules
 *      (snapshots byte for byte), the oracle list is read from its legacy path at BASE, and approvals are keyed by the new path
 *      (every approval names it). Any other move away is still a deletion.
 *   2. BROUGHT ALONG: a test under `packages/agent-run/test/` that names its source test in its header (a backticked `*.test.ts` path)
 *      is compared with that source AS IT WAS BEFORE THE PROGRAM (`PROGRAM_BASE`), not as it stands now, so a source that was later
 *      trimmed cannot hide a dropped case. Its case count may not fall.
 *   3. SKIP MARKERS: no test file in the repository may hold more `.skip`/`.only`/`.todo`/`it.fails` markers than the baseline.
 *
 * A file that differs is a failure unless it is import-only or approved (an approval may name how many cases the file may lose).
 * Exit 1 on any failure. Where BASE cannot be read (a shallow clone), or the diff against it fails, a LOCAL run reports that and passes. In CI
 * (`CI` set) the same condition FAILS, as does a run without `AGENT_RUN_BASE`: an unreadable base must not pass for a clean range.
 *   4. BOUND APPROVALS: an approval that carries a `blob` (the git blob hash of the file as it was approved) fails once the file's content
 *      differs, so a permanent exemption cannot be ridden by a later edit; re-approve it with the new `git hash-object`.
 */
import { git as runGit } from './lib/git.mjs';
import { existsSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, resolve } from 'node:path';
import { collectModuleSources, toPosix } from './lib/moduleImports.mjs';
import { classifyOracleChange, currentPathOf, EXACT, isGuarded, LEGACY_ORACLE_LISTS, ORACLE_LIST, parseOracleList } from './lib/oracleScope.mjs';
import { APPROVED, PROGRAM_BASE } from './tests-unchanged.approved.mjs';

const repoRoot = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const TEST_FILE = /\.(test|spec)\.[cm]?[jt]sx?$/;
const BROUGHT_ALONG_DIR = 'packages/agent-run/test';
/**
 * Skip markers the repository holds today (all outside this program's tests). It may only fall.
 * 21 → 22 (2026-11-17): `qa-e2e/tests/vsix-offline-acceptance.spec.ts` `skip()` — a precondition
 * helper (no VS Code install / VSIX / offline environment on the host), not a disabled assertion.
 * 22 → 27 (2026-11-25): `qa-e2e/tests/studio-offline-acceptance.spec.ts` — five `test.skip(condition, reason)` precondition
 * guards (customer-project mode, no signed-in session, no prepared on-device model); each runs its assertion whenever its
 * environment is present, so none disables one.
 * 27 → 28 (2026-12-30): `qa-e2e/tests/canvas-offline-media.spec.ts` and `qa-setup.unit.spec.ts` — the same customer-project
 * precondition (`BF_PROJECT_ID`) the other specs of the suite use (26 were counted before them).
 * 28 → 29 (2026-12-31): `qa-e2e/tests/canvas-fullscreen-theme.spec.ts` — the same customer-project precondition
 * (`BF_PROJECT_ID`). Approved by the planning model.
 * 29 → 30 (2027-01-02): `qa-e2e/tests/failure-state.unit.spec.ts`, a new file — the same customer-project precondition
 * (`BF_PROJECT_ID`). Approved by the planning model.
 */
const SKIP_MARKER_BASELINE = 30;

/** True under CI (GitHub Actions sets `CI=true`). */
const IN_CI = Boolean(process.env.CI) && !['false', '0'].includes(String(process.env.CI).toLowerCase());

const approvedByFile = new Map(APPROVED.map((entry) => [entry.file, entry]));

function git(args) {
  return runGit(args, { cwd: repoRoot, stderr: 'ignore', maxBuffer: 256 * 1024 * 1024, timeout: 0 });
}

function readable(ref) {
  try {
    git(['rev-parse', '--verify', `${ref}^{commit}`]);
    return true;
  } catch {
    return false;
  }
}

// `||`, not `??`: CI passes an empty string on a manual run, which must fall back like an unset variable.
const BASE = process.env.AGENT_RUN_BASE || (readable('origin/main') ? 'origin/main' : 'HEAD');

/** The file's content at `ref`, or null when it was not there. */
function at(ref, file) {
  try {
    return git(['show', `${ref}:${file}`]);
  } catch {
    return null;
  }
}

/** A test file's body with everything §5.1 lets change normalised away: comments, imports, `vi.mock` paths, quote style, blank lines. */
function oracleLines(text) {
  return text
    .replace(/\/\*[\s\S]*?\*\//g, '')
    .replace(/^\s*\/\/.*$/gm, '')
    .replace(/^\s*import\s+[\s\S]*?from\s*['"][^'"]+['"]\s*;?\s*$/gm, '')
    .replace(/^\s*import\s*['"][^'"]+['"]\s*;?\s*$/gm, '')
    .replace(/^\s*export\s+(?:type\s+)?(?:\*|\{[\s\S]*?\})\s*from\s*['"][^'"]+['"]\s*;?\s*$/gm, '')
    .replace(/\bvi\.(do)?mock\(\s*['"][^'"]+['"]/g, 'vi.$1mock(<path>')
    .replace(/'/g, '"')
    .split('\n')
    .map((line) => line.trim())
    .filter((line) => line.length > 0);
}

/** How many test cases a file declares (`it(`, `test(`, and their `.each` forms). */
function caseCount(text) {
  return (text.match(/^\s*(?:it|test)(?:\.each\([\s\S]*?\))?\s*\(/gm) ?? []).length;
}

function skipMarkers(text) {
  return (text.match(/\b(?:it|test|describe)\.(?:skip|only|todo|fails)\b/g) ?? []).length;
}

/** Lines in `after` that are not in `before` (and vice versa), as a multiset difference. */
function lineDiff(before, after) {
  const count = new Map();
  for (const line of before) count.set(line, (count.get(line) ?? 0) + 1);
  const added = [];
  for (const line of after) {
    const n = count.get(line) ?? 0;
    if (n > 0) count.set(line, n - 1);
    else added.push(line);
  }
  const removed = [...count.entries()].flatMap(([line, n]) => Array(n).fill(line));
  return { added, removed };
}

let failures = 0;
let approvedCount = 0;

/** Something the comparison needs is missing. Locally: say so and skip. In CI: FAIL, so a broken base cannot pass for a clean range. */
function plumbing(message) {
  if (IN_CI) {
    failures += 1;
    console.log(`  FAIL ${message}`);
  } else {
    console.log(`  ${message} - comparison skipped.`);
  }
}

/** Compare one test with its oracle and print the verdict. A difference is a failure unless the file is approved within its allowance. */
function verdict(label, file, oracleText, currentText) {
  const { added, removed } = lineDiff(oracleLines(oracleText), oracleLines(currentText));
  const before = caseCount(oracleText);
  const after = caseCount(currentText);
  const newSkips = Math.max(0, skipMarkers(currentText) - skipMarkers(oracleText));
  const approval = approvedByFile.get(file);
  const allowedDrop = approval?.cases ?? 0;
  const problems = [];
  if (removed.length > 0 && !approval) problems.push(`${removed.length} oracle line(s) changed/removed (${added.length} added)`);
  if (after < before - allowedDrop) problems.push(`cases ${before} -> ${after}${allowedDrop ? ` (approved drop is ${allowedDrop})` : ''}`);
  if (newSkips > 0) problems.push(`${newSkips} new skip marker(s)`);
  if (problems.length > 0) {
    failures += 1;
    console.log(`  FAIL ${label}: ${problems.join('; ')}`);
    for (const line of removed.slice(0, 3)) console.log(`      - ${line.slice(0, 140)}`);
  } else if (approval && (removed.length > 0 || after < before)) {
    approvedCount += 1;
    console.log(`  approved ${label} (${approval.approvedBy}): ${approval.reason}`);
  } else {
    console.log(`  ok ${label}: import-only`);
  }
}

console.log(`check:tests-unchanged (enforced, base=${BASE}, program base=${PROGRAM_BASE})`);

const baseReadable = readable(BASE);
const programBaseReadable = readable(PROGRAM_BASE);
if (IN_CI && !process.env.AGENT_RUN_BASE) plumbing('CI ran the guard without AGENT_RUN_BASE (the oracle-base step in release.yml resolved no base), so the range would be empty');
if (!baseReadable) plumbing(`Base '${BASE}' is not readable here (shallow clone?)`);
if (!programBaseReadable) plumbing(`Program base '${PROGRAM_BASE}' is not readable here (shallow clone?)`);

// 1. EDITED ──────────────────────────────────────────────────────────────────────────────────────────────────────────
/**
 * The commit `BASE` and `HEAD` diverged from. A local HEAD behind a freshly fetched `origin/main` would otherwise read upstream's
 * changes as reverse edits of the oracle. Falls back to `BASE` itself where there is none.
 */
function diffBase() {
  try {
    return git(['merge-base', BASE, 'HEAD']).trim() || BASE;
  } catch {
    return BASE;
  }
}

/** Oracle-list entries (repo-relative paths) as the list reads at `ref`, or in the working tree when `ref` is null. */
function oracleListed(ref) {
  const text = ref === null
    ? (existsSync(resolve(repoRoot, ORACLE_LIST)) ? readFileSync(resolve(repoRoot, ORACLE_LIST), 'utf8') : null)
    // At BASE the list may still live at its legacy path (before the move into packages/).
    : [ORACLE_LIST, ...LEGACY_ORACLE_LISTS].map((path) => at(ref, path)).find((found) => found !== null) ?? null;
  const entries = parseOracleList(text);
  // Both namespaces: the names as written (the diff reports old paths at BASE) and where they live now.
  return [...new Set([...entries, ...entries.map(currentPathOf)])];
}

/** Files of the program's oracle that differ from BASE: modified or deleted, since BASE or uncommitted. Not by commit subject. */
function oracleEdited(base) {
  const listed = new Set([...oracleListed(base), ...oracleListed(null)]);
  // --no-renames: a moved oracle file is a deletion of the original (and an added file), never a quiet rename. T: a file turned symlink.
  const names = git(['diff', '--name-only', '--no-renames', '--diff-filter=MDT', base]).split('\n');
  return new Set(names.map((name) => name.trim()).filter((name) => name && isGuarded(name, listed)));
}

if (baseReadable) {
  const base = diffBase();
  let edited = [];
  let diffed = true;
  try {
    edited = [...oracleEdited(base)].sort();
  } catch {
    diffed = false;
    plumbing(`Cannot diff against '${BASE}'`);
  }
  for (const file of edited) {
    const original = at(base, file);
    if (original === null) {
      plumbing(`${file} differs from ${base.slice(0, 9)} but its original cannot be read`);
      continue;
    }
    const now = currentPathOf(file);
    const change = classifyOracleChange({
      existsNow: existsSync(resolve(repoRoot, file)),
      movedTargetExists: now !== file && existsSync(resolve(repoRoot, now)),
    });
    if (change === 'deleted') {
      const approval = approvedByFile.get(now);
      if (approval) {
        approvedCount += 1;
        console.log(`  approved ${file} deleted (${approval.approvedBy}): ${approval.reason}`);
      } else {
        failures += 1;
        console.log(`  FAIL ${file}: deleted`);
      }
      continue;
    }
    // A move along MOVED_PREFIXES is compared at its new path; anything else is read where it is.
    const target = change === 'moved' ? now : file;
    const label = change === 'moved' ? `${file} -> ${now}` : file;
    const current = readFileSync(resolve(repoRoot, target), 'utf8');
    if (EXACT.test(target)) {
      if (current === original) continue;
      const approval = approvedByFile.get(target);
      if (approval) {
        approvedCount += 1;
        console.log(`  approved ${label} (${approval.approvedBy}): ${approval.reason}`);
      } else {
        failures += 1;
        console.log(`  FAIL ${label}: a stored record changed`);
      }
      continue;
    }
    verdict(label, target, original, current);
  }
  if (diffed) console.log(`  ${edited.length} oracle file(s) differ from ${base === BASE ? BASE : `${BASE} (merge base ${base.slice(0, 9)})`}.`);
}

// 2. BROUGHT ALONG ───────────────────────────────────────────────────────────────────────────────────────────────────
if (programBaseReadable) {
  const pairs = [];
  for (const file of collectModuleSources(resolve(repoRoot, BROUGHT_ALONG_DIR))) {
    if (!TEST_FILE.test(file)) continue;
    const text = readFileSync(file, 'utf8');
    const header = text.slice(0, 1500);
    const rel = toPosix(file).replace(toPosix(repoRoot) + '/', '');
    // The source as it was before the program: it may be deleted or trimmed today.
    const sources = [...header.matchAll(/`([\w./-]+\.(?:test|spec)\.[cm]?[jt]sx?)`/g)]
      .map(([, path]) => path)
      .filter((path) => !path.startsWith('packages/agent-run/') && at(PROGRAM_BASE, path) !== null);
    if (sources.length === 1) pairs.push({ file: rel, source: sources[0], text });
  }
  if (pairs.length > 0) console.log(`  Brought-along tests in ${BROUGHT_ALONG_DIR}, against the source as it was before the program:`);
  for (const { file, source, text } of pairs) verdict(`${file} <- ${source}`, file, at(PROGRAM_BASE, source), text);
}

// 3. SKIP MARKERS ────────────────────────────────────────────────────────────────────────────────────────────────────
{
  let markers = 0;
  const holders = [];
  for (const file of git(['ls-files', '*.test.ts', '*.test.tsx', '*.test.mjs', '*.spec.ts']).split('\n')) {
    const name = file.trim();
    if (!name || !existsSync(resolve(repoRoot, name))) continue;
    const n = skipMarkers(readFileSync(resolve(repoRoot, name), 'utf8'));
    if (n > 0) {
      markers += n;
      holders.push(`${name} (${n})`);
    }
  }
  if (markers > SKIP_MARKER_BASELINE) {
    failures += 1;
    console.log(`  FAIL skip markers: ${markers} in the repository, baseline ${SKIP_MARKER_BASELINE}`);
    for (const holder of holders.slice(0, 8)) console.log(`      ${holder}`);
  } else {
    console.log(`  ok skip markers: ${markers} (baseline ${SKIP_MARKER_BASELINE})`);
  }
}

// 4. BOUND APPROVALS ─────────────────────────────────────────────────────────────────────────────────────────────────
{
  let bound = 0;
  let mismatched = 0;
  for (const entry of APPROVED) {
    if (!entry.blob) continue;
    bound += 1;
    const path = resolve(repoRoot, entry.file);
    const current = existsSync(path) ? git(['hash-object', '--', entry.file]).trim() : null;
    if (current !== entry.blob) {
      failures += 1;
      mismatched += 1;
      console.log(`  FAIL ${entry.file}: approved at blob ${entry.blob.slice(0, 9)}, now ${current ? current.slice(0, 9) : 'missing'}. The file changed after its approval: review the change and re-approve it in scripts/tests-unchanged.approved.mjs (git hash-object ${entry.file}).`);
    }
  }
  if (mismatched === 0) console.log(`  ok bound approvals: ${bound} approval(s) match their approved content`);
}

console.log(`  §5.1: only import / vi.mock path changes, or an approved entry in scripts/tests-unchanged.approved.mjs (${approvedCount} approved change(s) matched).`);
if (failures > 0) {
  console.log(`  FAIL ${failures} problem(s).`);
  process.exit(1);
}
console.log('  PASS');
process.exit(0);
