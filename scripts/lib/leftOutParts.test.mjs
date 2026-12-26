/** A package left out of a bundle stays out only while nothing in the bundle needs it. */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { LEFT_OUT, leaveOut } from './leftOutParts.mjs';

/** Sets the plugin up as esbuild would, and returns its hooks. */
function hooks(names) {
  const build = { initialOptions: {}, onResolve: (_, run) => { build.resolve = run; }, onLoad: (_, run) => { build.load = run; }, onEnd: (run) => { build.end = run; } };
  leaveOut('The app', names).setup(build);
  assert.equal(build.initialOptions.metafile, true);
  return build;
}
const metafile = (bytesInOutput) => ({
  inputs: { 'lib/Face.js': { imports: [{ path: `${LEFT_OUT}:heavy`, kind: 'dynamic-import' }] }, [`${LEFT_OUT}:heavy`]: { imports: [] } },
  outputs: { 'out.js': { inputs: { 'app.js': { bytesInOutput: 5 }, ...(bytesInOutput === null ? {} : { 'lib/Face.js': { bytesInOutput } }) } } },
});

test('an empty module stands in for the named packages only', () => {
  const build = hooks(['heavy']);
  assert.deepEqual(build.resolve({ path: 'heavy' }), { path: 'heavy', namespace: LEFT_OUT });
  assert.equal(build.resolve({ path: 'heavy/sub' }), undefined);
  assert.equal(build.load().contents, 'module.exports = {};');
});

test('regression: the build stops with the file\'s name once the part that needs the package is bundled', () => {
  // regression: with an empty module alone, the part would only have failed when somebody opened it.
  const { end } = hooks(['heavy']);
  assert.deepEqual(end({ metafile: metafile(null) }).errors, []);
  assert.deepEqual(end({ metafile: metafile(0) }).errors, []);
  assert.match(end({ metafile: metafile(120) }).errors[0].text, /The app leaves heavy out, and now bundles lib\/Face\.js, which needs it/);
});

test('regression: Rovr leaves out MediaPipe and hls.js, before any other resolver sees them', () => {
  // regression: the zip carried both, for two drei components nothing in the panel uses.
  const build = readFileSync(new URL('../../clients/chrome/build.mjs', import.meta.url), 'utf8');
  assert.match(build, /UNUSED_DREI_PARTS = \['@mediapipe\/tasks-vision', 'hls\.js'\]/);
  assert.match(build, /plugins: \[leaveOut\('Rovr', UNUSED_DREI_PARTS\), /);
  assert.match(build, /ownNamespaces: \['rovr-virtual', LEFT_OUT\]/);
});
