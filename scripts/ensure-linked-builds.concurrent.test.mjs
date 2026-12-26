/**
 * `scripts/ensure-linked-builds.mjs` run by several processes, and with sources edited while it builds.
 *   node --test scripts/ensure-linked-builds.concurrent.test.mjs
 *
 * Each case has a workspace and a socket of its own and is ordered by signals only, so the cases run side by side: nearly
 * all of their time is starting node and npm. The timeout only ends a case that hangs.
 */
import assert from 'node:assert/strict';
import { describe, test } from 'node:test';
import { linkedBuildWorkspace } from './lib/linkedBuildWorkspace.test-util.mjs';

const BASE = 'packages/base/src/index.ts';
const BASE_STAMP = 'packages/base/dist/.build-inputs';
const WAITING = /waiting for process \d+/;
const options = { timeout: 300_000 };

describe('ensure-linked-builds', { concurrency: 4 }, () => {
  test('a second run with nothing changed builds nothing, and --check passes', options, async (t) => {
    const world = await linkedBuildWorkspace(t);
    assert.equal((await world.run().exited).status, 0);
    const again = await world.run().exited;
    assert.match(again.output, /every linked dist is current/);
    assert.equal((await world.run(['--check']).exited).status, 0);
    assert.deepEqual(world.builds, { base: 1, ui: 1 });
  });

  test('regression: two processes never build one package at once, and the second does not build it again', options, async (t) => {
    const held = Promise.withResolvers();
    const reached = Promise.withResolvers();
    const secondBuild = Promise.withResolvers();
    const world = await linkedBuildWorkspace(t, async ({ pkg, event, nth }) => {
      if (pkg !== 'base') return;
      if (nth > 1) return void secondBuild.resolve();
      if (event !== 'cleaned') return;
      reached.resolve();
      await held.promise;
    });
    const first = world.run();
    await reached.promise;
    const second = world.run();
    await Promise.race([second.printed(WAITING), secondBuild.promise]);
    held.resolve();
    const [a, b] = await Promise.all([first.exited, second.exited]);
    assert.equal(a.status, 0, a.output);
    assert.equal(b.status, 0, b.output);
    assert.deepEqual(world.peak, { base: 1, ui: 1 });
    assert.deepEqual(world.builds, { base: 1, ui: 1 });
  });

  test('regression: a dependent is never built from a link another process has emptied', options, async (t) => {
    const reached = Promise.withResolvers();
    const bothBuilding = Promise.withResolvers();
    const uiStarted = Promise.withResolvers();
    const emptied = Promise.withResolvers();
    const uiBuilt = Promise.withResolvers();
    const world = await linkedBuildWorkspace(t, async ({ pkg, event, nth }) => {
      if (pkg === 'base' && nth === 1 && event === 'start') { reached.resolve(); await bothBuilding.promise; }
      if (pkg === 'base' && nth === 2) {
        // Only a process that builds `base` a second time gets here: its clean runs while `ui` is built from it.
        if (event === 'start') { bothBuilding.resolve(); await uiStarted.promise; }
        if (event === 'cleaned') { emptied.resolve(); await uiBuilt.promise; }
      }
      if (pkg === 'ui' && nth === 1) {
        if (event === 'start' && world.builds.base > 1) { uiStarted.resolve(); await emptied.promise; }
        if (event === 'emitted') uiBuilt.resolve();
      }
    });
    const first = world.run();
    await reached.promise;
    const second = world.run([], 'base-app');
    await Promise.race([second.printed(WAITING), bothBuilding.promise]);
    bothBuilding.resolve();
    const [a, b] = await Promise.all([first.exited, second.exited]);
    assert.equal(a.status, 0, a.output);
    assert.equal(b.status, 0, b.output);
    assert.equal(world.read('packages/ui/dist/index.js'), 'ui source=ui-v1 link=types of base-v1');
  });

  test('regression: a dependent whose link was rebuilt under it is built again from the finished link', options, async (t) => {
    const uiReached = Promise.withResolvers();
    const uiHeld = Promise.withResolvers();
    const relinked = Promise.withResolvers();
    const relinkHeld = Promise.withResolvers();
    const world = await linkedBuildWorkspace(t, async ({ pkg, event, nth }) => {
      if (pkg === 'ui' && nth === 1 && event === 'cleaned') { uiReached.resolve(); await uiHeld.promise; }
      if (pkg === 'base' && nth === 2 && event === 'cleaned') { relinked.resolve(); await relinkHeld.promise; }
    });
    const first = world.run();
    await uiReached.promise;
    world.write(BASE, 'base-v2');
    const second = world.run([], 'base-app');
    await relinked.promise;
    uiHeld.resolve(); // `ui` now reads a link with no declarations in it
    await Promise.race([first.printed(WAITING), first.exited]);
    relinkHeld.resolve();
    const [a, b] = await Promise.all([first.exited, second.exited]);
    assert.equal(a.status, 0, a.output);
    assert.equal(b.status, 0, b.output);
    assert.equal(world.read('packages/ui/dist/index.js'), 'ui source=ui-v1 link=types of base-v2');
    assert.equal(world.peak.base, 1);
    assert.equal((await world.run(['--check']).exited).status, 0);
  });

  test('regression: inputs edited while a package builds are built again before the run succeeds', options, async (t) => {
    const world = await linkedBuildWorkspace(t, ({ pkg, event, nth }) => {
      if (pkg === 'base' && nth === 1 && event === 'cleaned') world.write(BASE, 'base-v2');
    });
    const done = await world.run().exited;
    assert.equal(done.status, 0, done.output);
    assert.match(done.output, /packages\/base\/src\/index\.ts/);
    assert.equal(world.read('packages/ui/dist/index.js'), 'ui source=ui-v1 link=types of base-v2');
    assert.deepEqual(world.builds, { base: 2, ui: 1 });
    assert.equal((await world.run(['--check']).exited).status, 0);
  });

  test('regression: an edit undone before the build ends does not certify the output built from it', options, async (t) => {
    const world = await linkedBuildWorkspace(t, ({ pkg, event, nth }) => {
      if (pkg !== 'base' || nth !== 1) return;
      if (event === 'start') world.write(BASE, 'base-other');
      if (event === 'cleaned') world.write(BASE, 'base-v1');
    });
    const done = await world.run().exited;
    assert.equal(done.status, 0, done.output);
    assert.equal(world.read('packages/base/dist/index.d.ts'), 'types of base-v1');
  });

  test('regression: inputs that change in every build fail the run, naming them, after a bounded number of builds', options, async (t) => {
    const world = await linkedBuildWorkspace(t, ({ pkg, event, nth }) => {
      if (pkg === 'base' && event === 'cleaned') world.write(BASE, `base-edit-${nth}`);
    });
    const done = await world.run().exited;
    assert.equal(done.status, 1, done.output);
    assert.match(done.output, /kept changing[^\n]*packages\/base\/src\/index\.ts/);
    assert.deepEqual(world.builds, { base: 3, ui: 0 });
    assert.equal(world.exists(BASE_STAMP), false);
    assert.equal((await world.run(['--check']).exited).status, 1);
  });

  test('regression: a failed build is not certified by the stamp of the build before it', options, async (t) => {
    const world = await linkedBuildWorkspace(t, ({ pkg, event, nth }) => ({ fail: pkg === 'base' && nth === 2 && event === 'start' }));
    assert.equal((await world.run().exited).status, 0);
    world.write(BASE, 'base-broken');
    const broken = await world.run().exited;
    assert.equal(broken.status, 1);
    assert.match(broken.output, /FAILED to rebuild: base/);
    assert.match(broken.errors, /^\[base\] emitting base/m, 'what a failed build printed is on stderr');
    world.write(BASE, 'base-v1');
    assert.equal((await world.run(['--check']).exited).status, 1, 'the dist holds base-broken, whatever the source says now');
  });

  test('regression: a checkout that is not installed fails, naming the missing directory, and builds nothing', options, async (t) => {
    const world = await linkedBuildWorkspace(t, undefined, { installed: false });
    const done = await world.run().exited;
    assert.equal(done.status, 1);
    assert.match(done.errors, /base: .*linked-builds-\w+.* has no node_modules: install first/);
    assert.deepEqual(world.builds, { base: 0, ui: 0 });
    assert.equal(world.exists('node_modules'), false);
  });

  test('regression: a build whose script was killed is waited for, and then built once more', options, async (t) => {
    const reached = Promise.withResolvers();
    const held = Promise.withResolvers();
    const secondBuild = Promise.withResolvers();
    const steps = [];
    const world = await linkedBuildWorkspace(t, async ({ pkg, event, nth }) => {
      if (pkg !== 'base') return;
      steps.push(`${nth} ${event}`);
      if (nth > 1) return void secondBuild.resolve();
      if (event !== 'cleaned') return;
      reached.resolve();
      await held.promise;
    });
    const killed = world.run();
    await reached.promise;
    killed.child.kill('SIGKILL');
    await killed.exited;
    world.write(BASE, 'base-v2'); // so what the first build writes can be told from what the second does
    const next = world.run();
    await Promise.race([next.printed(WAITING), secondBuild.promise]);
    assert.equal(world.builds.base, 1, 'the next run waits while the first build is still running');
    assert.match((await world.run(['--check']).exited).output, /base is being built now by process \d+/);
    held.resolve();
    const done = await next.exited;
    assert.equal(done.status, 0, done.output);
    assert.deepEqual(steps, ['1 start', '1 cleaned', '1 emitted', '2 start', '2 cleaned', '2 emitted']);
    assert.deepEqual(world.peak, { base: 1, ui: 1 });
    assert.equal(world.read('packages/base/dist/index.d.ts'), 'types of base-v2');
    assert.equal(world.read('packages/ui/dist/index.js'), 'ui source=ui-v1 link=types of base-v2');
    assert.equal((await world.run(['--check']).exited).status, 0);
  });

  test('regression: --check of a package being built names the process that builds it, and builds nothing', options, async (t) => {
    const reached = Promise.withResolvers();
    const held = Promise.withResolvers();
    const world = await linkedBuildWorkspace(t, async ({ pkg, event }) => {
      if (pkg !== 'base' || event !== 'cleaned') return;
      reached.resolve();
      await held.promise;
    });
    const building = world.run();
    await reached.promise;
    const check = await world.run(['--check']).exited;
    held.resolve();
    assert.equal(check.status, 1);
    assert.match(check.output, new RegExp(`base is being built now by process ${building.child.pid}`));
    assert.equal((await building.exited).status, 0);
    assert.deepEqual(world.builds, { base: 1, ui: 1 });
  });

  test('regression: a launcher that does not say which process it is builds nothing, and the run fails', options, async (t) => {
    const world = await linkedBuildWorkspace(t);
    const file = 'scripts/lib/linkedBuildLauncher.mjs';
    const launcher = world.read(file);
    world.write(file, launcher.replace('console.log(process.pid);', "console.log('a warning');"));
    assert.notEqual(world.read(file), launcher);
    const done = await world.run().exited;
    assert.equal(done.status, 1, done.output);
    assert.match(done.errors, /base: could not start the build: .*"a warning"/);
    assert.deepEqual(world.builds, { base: 0, ui: 0 });
    assert.equal(world.exists(BASE_STAMP), false);
  });

  test('regression: a dependent edited while its link is built is built once, from the edited source', options, async (t) => {
    const world = await linkedBuildWorkspace(t, ({ pkg, event }) => {
      if (pkg === 'base' && event === 'cleaned') world.write('packages/ui/src/index.ts', 'ui-v2');
    });
    const done = await world.run().exited;
    assert.equal(done.status, 0, done.output);
    assert.equal(world.read('packages/ui/dist/index.js'), 'ui source=ui-v2 link=types of base-v1');
    assert.deepEqual(world.builds, { base: 1, ui: 1 });
  });
});
