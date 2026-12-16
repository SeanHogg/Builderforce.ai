/**
 * Which files are the PRD 35 program's oracle (§5.1), decided by PATH. Pure, so `oracleScope.test.mjs` can pin it and
 * `check-tests-unchanged.mjs` (the guard) and the approvals list share ONE answer.
 */

/** The Brain's run-store oracle: one list for every package (`runOracle.mjs <pkg>` filters it by prefix). */
export const ORACLE_LIST = 'packages/brain-embedded/src/run/parity/oracle.files.txt';

/**
 * The rest of the program's oracle, by path. Anything matching is held to §5.1 whoever committed it and whatever the subject says.
 * Every file under the agent-run test tree counts (fixtures and helpers too, not only `*.test.ts`), as does the whole Brain parity
 * directory (its snapshots, scenarios and normaliser decide what the snapshots prove) and the Brain's run harnesses. The oracle list
 * itself is guarded by `isGuarded` (a dropped line would free its test).
 */
export const GUARDED = [
  /^packages\/agent-run\/test\//,
  /^packages\/agent-loop\/.*\.test\.[cm]?[jt]sx?$/,
  /^agent-runtime\/src\/run\/[^/]+\.test\.[cm]?[jt]sx?$/,
  /^agent-runtime\/src\/conformance\//,
  /^api\/src\/application\/runtime\/cloudAdapter\.(?:conformance|sharedTask)\.test\.ts$/,
  /^packages\/brain-embedded\/src\/run\/parity\//,
  /^packages\/brain-embedded\/src\/test\/(?:brainRunHarness|continueHarness|draftHost|engineKit)\.tsx?$/,
  // The Area R scenarios' harness and the tool-selection suite (with its testkit) that moved onto the agent's selection.
  /^packages\/brain-embedded\/src\/run\/areaR\/harness\.tsx?$/,
  /^packages\/brain-embedded\/src\/selectTools(?:\.pins\.test|\.test|\.testkit)\.tsx?$/,
];

/** Stored records, not code: any difference at all (an inserted key, a changed value) fails unless approved. */
export const EXACT = /^packages\/brain-embedded\/src\/run\/parity\/snapshots\//;

/** The repo-relative paths an `oracle.files.txt` names (blank lines and `#` comments dropped). */
export function parseOracleList(text) {
  return (text ?? '').split(/\r?\n/).map((line) => line.trim()).filter((line) => line && !line.startsWith('#'));
}

/**
 * Directories that MOVED, as `from` -> `to` (repo-relative, trailing slash). Only `brain-embedded/` holds oracle files; the other
 * libraries that moved into `packages/` with it (builderforce-embedded, sdk, insights-sdk, studio) match nothing in `GUARDED` or the
 * oracle list. A move along one of these prefixes is compared at its new path (`check-tests-unchanged.mjs`); any other move is a deletion.
 */
export const MOVED_PREFIXES = [{ from: 'brain-embedded/', to: 'packages/brain-embedded/' }];

/** The path a file lives at now: an old path under a `MOVED_PREFIXES` `from` maps to its `to`; any other path is returned as is. */
export function currentPathOf(path) {
  const moved = MOVED_PREFIXES.find(({ from }) => path.startsWith(from));
  return moved ? moved.to + path.slice(moved.from.length) : path;
}

/** The paths a file lived at before it moved (the reverse of `currentPathOf`); empty when it is not under a moved `to`. */
export function legacyPathsOf(path) {
  return MOVED_PREFIXES.filter(({ to }) => path.startsWith(to)).map(({ from, to }) => from + path.slice(to.length));
}

/** Where the oracle list lived before the move, so BASE can still be read. */
export const LEGACY_ORACLE_LISTS = legacyPathsOf(ORACLE_LIST);

/**
 * What became of a guarded file the diff reports: still `present`, `moved` along `MOVED_PREFIXES` (compare it at its new path), or
 * `deleted` (a failure unless approved). Pure, so the move-versus-delete decision is pinned by `oracleScope.test.mjs`.
 */
export function classifyOracleChange({ existsNow, movedTargetExists }) {
  if (existsNow) return 'present';
  return movedTargetExists ? 'moved' : 'deleted';
}

/** True when `path` (repo-relative, forward slashes) is held to §5.1. `listed` is the Set of paths the oracle list names. An old path counts when its current path does. */
export function isGuarded(path, listed) {
  const now = currentPathOf(path);
  return now === ORACLE_LIST || listed.has(path) || listed.has(now) || GUARDED.some((pattern) => pattern.test(now));
}
