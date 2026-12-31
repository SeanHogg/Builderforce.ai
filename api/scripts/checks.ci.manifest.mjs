/**
 * The SLOW guards: too long for `npm test`'s `pretest` (`npm run check`, the manifest in checks.manifest.mjs), so
 * they run in CI as their own leg (`npm run check:ci`) and, for the duplicate gate, from the pre-push hook
 * (scripts/pre-push-check.mjs). Same shape and runner as the default manifest:
 * [reporting name, script, ...args], paths relative to this file, run by `../scripts/run-checks.mjs`.
 */
export default [
  // AE-G090 run-delta duplicate-implementation gate: a change must not leave an introduced/grown duplicate group behind
  // (over 120 s: it measures the whole repo). Same base as check:tests-unchanged (AGENT_RUN_BASE, set by CI to the push's
  // `before` commit; HEAD locally).
  ['check:duplicate-implementations', '../../scripts/check-duplicate-implementations.mjs'],
  // The whole-tree scanner (`scripts/scan-codebase.mjs`) over a small FIXTURE tree, single and `--all`: it spawns real
  // scans with 240 s / 480 s timeouts (plain node:test).
  // The release job scans actual product sources as well as exercising the fixture contract.
  ...(process.env.GITHUB_ACTIONS === 'true' && process.env.RUNNER_TEMP ? [
    ['check:product-scan', '../../scripts/scan-codebase.mjs', '--only', 'code-shield', '--out', process.env.RUNNER_TEMP + '/product-scan'],
  ] : []),
  ['check:scan-snapshot', '../../scripts/scanSnapshot.test.mjs'],
  // The scan's cycle rule over the real api/src, twice (about a minute in total).
  ['check:api-import-cycles', '../../scripts/apiImportCycles.test.mjs'],
  ['check:scan-codebase', '../../scripts/scan-codebase.test.mjs'],
  // scripts/ensure-linked-builds.mjs run by several processes at once over a small FIXTURE workspace: it starts dozens of
  // node and npm processes (plain node:test).
  ['check:linked-builds-concurrent', '../../scripts/ensure-linked-builds.concurrent.test.mjs'],
  ['check:linked-builds-force-color', '../../scripts/ensure-linked-builds.forceColor.test.mjs'],
  ['check:qa-container-errors', '../qa-container/shortError.test.mjs'],
];
