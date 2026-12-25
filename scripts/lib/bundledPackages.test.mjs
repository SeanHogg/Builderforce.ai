/** What a metafile says was bundled, down to the packages inside a pre-bundled one, and which of them lack a notice. */
import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { after, test } from 'node:test';
import { bundledPackages, noticedPackages, packagesWithoutNotice } from './bundledPackages.mjs';

const root = mkdtempSync(join(tmpdir(), 'bundled-packages-'));
after(() => rmSync(root, { recursive: true, force: true }));

function put(file, content) {
  const path = join(root, file);
  mkdirSync(dirname(path), { recursive: true });
  writeFileSync(path, typeof content === 'string' ? content : JSON.stringify(content));
}

put('node_modules/outer/package.json', { dependencies: { '@up/utils': '1', snap: '1' } });
put('node_modules/outer/dist/outer.js', '');
put('node_modules/outer/dist/outer.js.map', {
  sources: ['../src/a.ts', '../../snap/dist/snap.js', '../../utils/dist/utils.js', '../../../node_modules/tiny/index.mjs'],
});
put('node_modules/snap/package.json', {});
put('node_modules/snap/dist/snap.js.map', { sources: ['../../../node_modules/@deep/css/lib/x.js'] });

const metafile = (inputs) => ({ outputs: { 'out.js': { inputs } } });
const RULE = '-'.repeat(78);

test('regression: the packages inside a pre-bundled package are found through its source maps', () => {
  // regression: the replay recorder ships PostCSS, but its metafile names only rrweb.
  const packages = bundledPackages(metafile({ 'src/a.ts': { bytesInOutput: 5 }, 'node_modules/outer/dist/outer.js': { bytesInOutput: 5 } }), root);
  assert.deepEqual([...packages.keys()], ['@deep/css', '@up/utils', 'outer', 'snap', 'tiny']);
  assert.ok(packages.get('snap'));
  assert.equal(packages.get('tiny'), null);
});

test('our own sources and an input that left no bytes are not reported', () => {
  assert.equal(bundledPackages(metafile({ 'src/a.ts': { bytesInOutput: 5 }, 'node_modules/outer/dist/outer.js': { bytesInOutput: 0 } }), root).size, 0);
});

test('regression: a bundled package without its own section is reported', () => {
  const notices = `Intro naming tiny.\n\n${RULE}\nouter, @up/utils 2.1.7 — https://example.com\n${RULE}\n\ntext\n\n${RULE}\nsnap 1.0.0\n${RULE}\n`;
  assert.deepEqual([...noticedPackages(notices)], ['outer', '@up/utils', 'snap']);
  assert.deepEqual([...noticedPackages(notices.replaceAll('\n', '\r\n'))], ['outer', '@up/utils', 'snap']);
  assert.deepEqual(packagesWithoutNotice(new Map([['outer', null], ['tiny', null]]), notices), ['tiny']);
});
