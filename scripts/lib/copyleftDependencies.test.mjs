/**
 * The copyleft rule (`copyleftDependencies.mjs`) and the production tree it walks, pinned. Plain node:test.
 */
import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { ACCEPTED, MISLABELLED, copyleftProblems, declaredLicence, installedLicences, isCopyleft } from './copyleftDependencies.mjs';
import { productionSnapshots } from './pnpmLockfile.mjs';

const LOCK = `lockfileVersion: '9.0'

importers:

  app:
    dependencies:
      chat:
        specifier: 1.0.0
        version: 1.0.0(peer@1.0.0)
      '@own/lib':
        specifier: workspace:*
        version: link:../packages/lib
    devDependencies:
      dev-only:
        specifier: 1.0.0
        version: 1.0.0
    optionalDependencies:
      native:
        specifier: 1.0.0
        version: 1.0.0

  packages/lib:
    dependencies:
      '@own/app':
        specifier: workspace:*
        version: link:../../app
      from-lib:
        specifier: 1.0.0
        version: 1.0.0
    devDependencies:
      lib-dev-only:
        specifier: 1.0.0
        version: 1.0.0

packages:

  chat@1.0.0:
    resolution: {integrity: sha512-x}

  '@native/linux@1.0.0':
    resolution: {integrity: sha512-x}
    cpu: [x64]
    os: [linux]

snapshots:

  '@native/linux@1.0.0':
    dependencies:
      linux-helper: 1.0.0
    optional: true

  chat@1.0.0(peer@1.0.0):
    dependencies:
      signal: 6.0.0

  dev-only@1.0.0: {}

  from-lib@1.0.0: {}

  lib-dev-only@1.0.0: {}

  linux-helper@1.0.0: {}

  native@1.0.0:
    optionalDependencies:
      '@native/linux': 1.0.0

  signal@6.0.0: {}
`;

const TREE = ['@native/linux@1.0.0', 'chat@1.0.0', 'from-lib@1.0.0', 'linux-helper@1.0.0', 'native@1.0.0', 'signal@6.0.0'];
const mit = (overrides = {}) => new Map(Object.entries({ ...Object.fromEntries(TREE.map((id) => [id, 'MIT'])), ...overrides }));
const check = (licences, options = {}) => copyleftProblems({ lockText: LOCK, importer: 'app', licences, ...options });

test('the production tree leaves devDependencies out and follows optional, transitive and linked ones', () => {
  assert.deepEqual(productionSnapshots(LOCK, 'app').map(([key]) => key.split('(')[0]), TREE);
  assert.throws(() => productionSnapshots(LOCK, 'missing'), /no importer missing/);
});

for (const licence of [
  'GPL-3.0', 'GPL-2.0-only', 'AGPL-3.0-or-later', 'LGPL-2.1+', 'GPLv3', 'GNU LGPL', 'GNU General Public License v3',
  'GPL-2.0 WITH Classpath-exception-2.0', 'Apache-2.0 AND LGPL-3.0-or-later', '(MIT AND (GPL-2.0 OR AGPL-3.0))', '(GPL-3.0)',
]) test(`${licence} is copyleft`, () => assert.equal(isCopyleft(licence), true));

for (const licence of [
  'MIT', 'Apache-2.0', 'MPL-2.0', '(MIT OR GPL-3.0-or-later)', 'GPL-2.0 OR (BSD-3-Clause AND MIT)', 'MIT/GPL', 'SEE LICENSE IN LICENSE', '',
]) test(`${licence || 'an empty licence'} is not`, () => assert.equal(isCopyleft(licence), false));

test('a manifest declares its licence as a string, an object or a list of choices', () => {
  assert.equal(declaredLicence({ license: 'MIT' }), '(MIT)');
  assert.equal(declaredLicence({ license: { type: 'GPL-3.0' } }), '(GPL-3.0)');
  assert.equal(isCopyleft(declaredLicence({ licenses: [{ type: 'GPL-3.0' }, { type: 'MIT' }] })), false);
  assert.equal(declaredLicence({}), null);
});

test('regression: a GPL package deep in the production tree fails, a development one does not', () => {
  // regression: agent-runtime shipped libsignal 6 (GPL-3.0) through its MIT WhatsApp library.
  assert.deepEqual(check(mit({ 'signal@6.0.0': 'GPL-3.0', 'dev-only@1.0.0': 'GPL-3.0' })).problems, ['signal@6.0.0: GPL-3.0']);
  assert.deepEqual(check(mit()).problems, []);
});

test('regression: a package known to say MIT over copyleft code fails whatever its manifest says', () => {
  const { problems } = check(mit(), { mislabelled: { signal: 'has AGPL files' } });
  assert.deepEqual(problems, ['signal@6.0.0: has AGPL files']);
  assert.ok(MISLABELLED['whatsapp-rust-bridge']);
});

test('an accepted package passes and is reported, also by prefix; a list entry covers nothing else', () => {
  const licences = mit({ 'signal@6.0.0': 'GPL-3.0', '@native/linux@1.0.0': 'LGPL-3.0' });
  const result = check(licences, { accepted: { '@native/*': 'a reason' } });
  assert.deepEqual(result.accepted, ['@native/linux@1.0.0']);
  assert.deepEqual(result.problems, ['signal@6.0.0: GPL-3.0']);
  assert.ok(Object.values(ACCEPTED).every((reason) => reason.length > 0));
});

test('a package that is not installed fails, unless it is for another platform; one without a licence is reported', () => {
  const licences = mit({ 'from-lib@1.0.0': null });
  licences.delete('@native/linux@1.0.0');
  licences.delete('linux-helper@1.0.0');
  licences.delete('chat@1.0.0');
  const { problems, notInstalled, undeclared } = check(licences);
  assert.deepEqual(problems, ['chat@1.0.0: not installed, so its licence is unknown (install every workspace package it comes from first)']);
  assert.deepEqual(notInstalled, ['@native/linux@1.0.0', 'linux-helper@1.0.0']);
  // On that platform its dependency has to be there.
  assert.equal(check(mit()).notInstalled.length, 0);
  const onLinux = mit();
  onLinux.delete('linux-helper@1.0.0');
  assert.match(check(onLinux).problems.join(), /^linux-helper@1\.0\.0: not installed/);
  assert.deepEqual(undeclared, ['from-lib@1.0.0']);
});

test('licences are read from every package in the pnpm store', () => {
  const root = mkdtempSync(join(tmpdir(), 'copyleft-'));
  try {
    const add = (slot, name, license) => {
      const dir = join(root, 'node_modules', '.pnpm', slot, 'node_modules', name);
      mkdirSync(dir, { recursive: true });
      writeFileSync(join(dir, 'package.json'), JSON.stringify({ name, version: '1.0.0', license }));
    };
    add('plain@1.0.0', 'plain', 'MIT');
    add('@scope+long_name-cut-off-hash', '@scope/name', 'GPL-3.0');
    mkdirSync(join(root, 'node_modules', '.pnpm', 'node_modules', '.bin'), { recursive: true });
    assert.deepEqual([...installedLicences(root)].sort(), [['@scope/name@1.0.0', '(GPL-3.0)'], ['plain@1.0.0', '(MIT)']]);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});
