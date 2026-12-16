/**
 * The guarded-set decision of `check:tests-unchanged`, pinned. Run by `npm run check` (api/scripts/checks.manifest.mjs) with plain
 * `node`, so a change to what the guard examines cannot pass CI unseen.
 */
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { classifyOracleChange, currentPathOf, EXACT, isGuarded, LEGACY_ORACLE_LISTS, legacyPathsOf, MOVED_PREFIXES, ORACLE_LIST, parseOracleList } from './oracleScope.mjs';

const listed = new Set(parseOracleList('# a comment\npackages/brain-embedded/src/runDriver.test.ts\n\nclients/chrome/src/host/rovrRunHost.test.ts\r\n'));

test('a file the oracle list names is guarded, wherever it lives', () => {
  assert.equal(isGuarded('packages/brain-embedded/src/runDriver.test.ts', listed), true);
  assert.equal(isGuarded('clients/chrome/src/host/rovrRunHost.test.ts', listed), true);
});

test('the list itself is guarded, so a dropped line cannot free its test', () => {
  assert.equal(isGuarded(ORACLE_LIST, new Set()), true);
});

test('everything under packages/agent-run/test is guarded, fixtures and helpers included', () => {
  assert.equal(isGuarded('packages/agent-run/test/x', listed), true);
  assert.equal(isGuarded('packages/agent-run/test/support/fixture.ts', listed), true);
  assert.equal(isGuarded('packages/agent-run/src/index.ts', listed), false);
});

test('a parity snapshot is guarded and compared exactly; the Brain parity code is guarded but not exact', () => {
  const snapshot = 'packages/brain-embedded/src/run/parity/snapshots/ask-user-terminal.json';
  assert.equal(isGuarded(snapshot, listed), true);
  assert.equal(EXACT.test(snapshot), true);
  assert.equal(isGuarded('packages/brain-embedded/src/run/parity/normalise.ts', listed), true);
  assert.equal(EXACT.test('packages/brain-embedded/src/run/parity/normalise.ts'), false);
});

test('the kernel, run and conformance tests are guarded', () => {
  assert.equal(isGuarded('packages/agent-loop/src/askUser.test.ts', listed), true);
  assert.equal(isGuarded('agent-runtime/src/run/channelHardening.test.ts', listed), true);
  assert.equal(isGuarded('agent-runtime/src/conformance/crossAdapter.test.ts', listed), true);
  assert.equal(isGuarded('api/src/application/runtime/cloudAdapter.conformance.test.ts', listed), true);
  assert.equal(isGuarded('packages/brain-embedded/src/test/engineKit.ts', listed), true);
});

test('the Area R harness and the tool-selection suite are guarded; the selection source itself is not', () => {
  assert.equal(isGuarded('packages/brain-embedded/src/run/areaR/harness.ts', listed), true);
  assert.equal(isGuarded('packages/brain-embedded/src/selectTools.test.ts', listed), true);
  assert.equal(isGuarded('packages/brain-embedded/src/selectTools.pins.test.ts', listed), true);
  assert.equal(isGuarded('packages/brain-embedded/src/selectTools.testkit.ts', listed), true);
  assert.equal(isGuarded('packages/brain-embedded/src/selectTools.ts', listed), false);
});

test('an ordinary test outside the set is free: ordinary feature work is not blocked', () => {
  assert.equal(isGuarded('api/src/application/marketing/campaignEngine.test.ts', listed), false);
  assert.equal(isGuarded('frontend/src/app/page.test.tsx', listed), false);
  assert.equal(isGuarded('agent-runtime/src/cron/cron-protocol-conformance.test.ts', listed), false);
  assert.equal(isGuarded('agent-runtime/src/run/nested/deep.test.ts', listed), false);
  assert.equal(isGuarded('packages/brain-embedded/src/test/otherHelper.ts', listed), false);
});

test('a path is matched whole, not by a substring', () => {
  assert.equal(isGuarded('x/packages/agent-run/test/y.ts', listed), false);
});

test('the list parser drops comments, blanks and CR', () => {
  assert.deepEqual([...listed], ['packages/brain-embedded/src/runDriver.test.ts', 'clients/chrome/src/host/rovrRunHost.test.ts']);
});

test('regression: oracle follows the packages/ move - currentPathOf maps an old path and leaves the rest alone', () => {
  assert.deepEqual(MOVED_PREFIXES, [{ from: 'brain-embedded/', to: 'packages/brain-embedded/' }]);
  assert.equal(currentPathOf('brain-embedded/src/run/parity/normalise.ts'), 'packages/brain-embedded/src/run/parity/normalise.ts');
  assert.equal(currentPathOf('packages/brain-embedded/src/a.ts'), 'packages/brain-embedded/src/a.ts');
  assert.equal(currentPathOf('clients/chrome/src/a.ts'), 'clients/chrome/src/a.ts');
  assert.equal(currentPathOf('x/brain-embedded/src/a.ts'), 'x/brain-embedded/src/a.ts');
});

test('regression: oracle follows the packages/ move - legacyPathsOf is the reverse, and the list is found at its old place', () => {
  assert.deepEqual(legacyPathsOf('packages/brain-embedded/src/a.ts'), ['brain-embedded/src/a.ts']);
  assert.deepEqual(legacyPathsOf('clients/chrome/src/a.ts'), []);
  assert.deepEqual(legacyPathsOf('brain-embedded/src/a.ts'), []);
  assert.deepEqual(LEGACY_ORACLE_LISTS, ['brain-embedded/src/run/parity/oracle.files.txt']);
});

test('regression: oracle follows the packages/ move - isGuarded sees old paths', () => {
  // An old guarded path (its current path matches GUARDED, the list file, or the listed set).
  assert.equal(isGuarded('brain-embedded/src/run/parity/snapshots/ask-user-terminal.json', new Set()), true);
  assert.equal(isGuarded('brain-embedded/src/run/parity/oracle.files.txt', new Set()), true);
  assert.equal(isGuarded('brain-embedded/src/runDriver.test.ts', listed), true);
  // An old path that is not guarded stays unguarded.
  assert.equal(isGuarded('brain-embedded/src/selectTools.ts', listed), false);
  assert.equal(isGuarded('brain-embedded/src/test/otherHelper.ts', listed), false);
  // A path outside MOVED_PREFIXES is decided as before.
  assert.equal(isGuarded('sdk/src/run/parity/x.ts', listed), false);
  assert.equal(isGuarded('packages/agent-run/test/x.ts', new Set()), true);
});

test('regression: oracle follows the packages/ move - a move is not a deletion, a plain deletion still is', () => {
  assert.equal(classifyOracleChange({ existsNow: true, movedTargetExists: false }), 'present');
  assert.equal(classifyOracleChange({ existsNow: false, movedTargetExists: true }), 'moved');
  assert.equal(classifyOracleChange({ existsNow: false, movedTargetExists: false }), 'deleted');
  // The guard compares a 'moved' file at its new path with the same verdict as an in-place edit, so a moved-and-edited file fails there
  // and a moved-and-unchanged one passes; only 'deleted' fails outright.
});
