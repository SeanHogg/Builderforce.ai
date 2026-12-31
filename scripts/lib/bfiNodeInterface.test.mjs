/** `index.js` and the addons of one vendored bfi-node have one interface number. Run with plain `node --test`. */
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { addonInterface, faceInterface, interfaceProblems, loadPair, requireOneInterface } from './bfiNodeInterface.mjs';

const INDEX = fileURLToPath(new URL('../../packages/bfi-node/index.js', import.meta.url));
const face = (n) => `'use strict';\nconst INTERFACE = ${n};\n`;
const lib = (n) => `/// The interface.\n#[napi]\npub const INTERFACE: u32 = ${n};\n`;

/** Loads an addon with the text `source` (JavaScript, which `require` runs) through the vendored index.js. */
function loadFake(source) {
  const dir = mkdtempSync(join(tmpdir(), 'bfi-interface-'));
  try {
    const addon = join(dir, 'addon.js');
    writeFileSync(addon, source);
    return loadPair(INDEX, addon);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

test('reads the number of both sources, with either line ending', () => {
  assert.equal(faceInterface(face(3)), 3);
  assert.equal(addonInterface(lib(3)), 3);
  assert.equal(faceInterface(face(3).replaceAll('\n', '\r\n')), 3);
  assert.equal(addonInterface(lib(3).replaceAll('\n', '\r\n')), 3);
});

test('the vendored index.js states a number', () => {
  assert.equal(typeof faceInterface(readFileSync(INDEX, 'utf8')), 'number');
});

test('regression: a commit whose index.js and addon source differ is refused, with both numbers', () => {
  assert.equal(requireOneInterface({ indexJs: face(3), libRs: lib(3), commit: 'abc' }), 3);
  assert.throws(() => requireOneInterface({ indexJs: face(3), libRs: lib(2), commit: 'abc' }), /index\.js at abc needs addon interface 3, but its addons have 2/);
});

test('regression: a source that states no number is refused, not taken as equal', () => {
  assert.throws(() => requireOneInterface({ indexJs: '', libRs: '', commit: 'abc' }), /index\.js at abc states no INTERFACE/);
  assert.throws(() => requireOneInterface({ indexJs: face(3), libRs: '', commit: 'abc' }), /src\/lib\.rs at abc states no INTERFACE/);
});

test('regression: an addon of another interface is a mismatch, in index.js\'s own words', () => {
  const { mismatch, unloaded } = loadFake('module.exports = { INTERFACE: 9999 };');
  assert.match(mismatch, /addon interface 9999/);
  assert.equal(unloaded, undefined);
});

test('an addon of the same interface has no problem', () => {
  const same = faceInterface(readFileSync(INDEX, 'utf8'));
  assert.deepEqual(loadFake(`module.exports = { INTERFACE: ${same} };`), {});
});

test('an addon that cannot load here is told apart from a mismatch, also when it ends the process', () => {
  const thrown = loadFake('throw new Error("no such library");');
  assert.match(thrown.unloaded, /no such library/);
  assert.equal(thrown.mismatch, undefined);
  assert.match(loadFake('process.exit(3);').unloaded, /ended with 3/);
});

test('--check: index.js is held to the recorded number, and a record from before it passes', () => {
  assert.deepEqual(interfaceProblems({ indexJs: face(3), record: { interface: 3 } }), []);
  assert.deepEqual(interfaceProblems({ indexJs: face(2), record: {} }), []);
  assert.match(interfaceProblems({ indexJs: face(2), record: { interface: 3 } })[0], /needs addon interface 2, but the vendored addons have 3/);
});
