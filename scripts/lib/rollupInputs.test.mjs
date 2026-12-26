/** What a rollup, rolldown or vite build contained, as `bundleNotices.mjs` reads it. Run with plain `node --test`. */
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { after, test } from 'node:test';
import { recordedInputs, recordInputs } from '../../agent-runtime/scripts/recordedInputs.mjs';
import { collectInputs, rollupMetafile, writeNotices } from './rollupInputs.mjs';

const dir = mkdtempSync(join(tmpdir(), 'rollup-inputs-'));
after(() => rmSync(dir, { recursive: true, force: true }));
const at = (file) => resolve(dir, file);
const chunk = (modules) => ({ type: 'chunk', modules: Object.fromEntries(Object.entries(modules).map(([id, renderedLength]) => [id, { renderedLength }])) });

test('modules keep their size, queries are dropped and virtual modules are left out', () => {
  const { outputs } = rollupMetafile({ 'a.js': chunk({ [at('x.js')]: 5, [at('unused.js')]: 0, [`${at('w.js')}?worker`]: 2, '\0helpers.js': 9 }) });
  assert.deepEqual(outputs['a.js'].inputs, { [at('x.js')]: { bytesInOutput: 5 }, [at('unused.js')]: { bytesInOutput: 0 }, [at('w.js')]: { bytesInOutput: 2 } });
});

test('regression: a font, a stylesheet and what it imports count, though they render no code', () => {
  const { outputs } = rollupMetafile({ 'a.js': chunk({ [at('main.css')]: 0 }), 'f.woff2': { type: 'asset', originalFileNames: ['fonts/f.woff2'] } }, { root: dir, watched: [at('imported.css'), at('vite.config.ts')] });
  const files = Object.values(outputs).flatMap(({ inputs }) => Object.entries(inputs)).filter(([, { bytesInOutput }]) => bytesInOutput > 0).map(([file]) => file);
  assert.deepEqual(files.sort(), [at('fonts/f.woff2'), at('imported.css'), at('main.css')].sort());
});

test('the plugin hands over each build, with or without the watch files rolldown lacks', () => {
  const seen = [];
  const plugin = collectInputs((metafile) => seen.push(metafile));
  plugin.generateBundle.call({}, {}, { 'a.js': chunk({ [at('x.js')]: 1 }) });
  plugin.configResolved({ root: dir });
  plugin.generateBundle.call({ getWatchFiles: () => [at('s.css')] }, {}, {});
  assert.deepEqual(seen.map(({ outputs }) => Object.keys(outputs)), [['a.js'], ['stylesheets']]);
});

test('a vite build writes its notices once the bundle is written', () => {
  const calls = [];
  const plugin = writeNotices({ addMetafile: () => calls.push('add'), write: (file) => calls.push(file) }, 'out/NOTICES');
  plugin.generateBundle.call({}, {}, {});
  plugin.writeBundle();
  assert.deepEqual(calls, ['add', 'out/NOTICES']);
  assert.equal(plugin.apply, 'build');
});

test('regression: the runtime\'s builds reach the notice step, and none recorded is an error', () => {
  const cache = join(dir, 'cache');
  assert.throws(() => recordedInputs(cache), /run tsdown first/);
  const run = (names, expected = names.length) => {
    const plugin = recordInputs(expected, cache);
    for (const name of names) plugin.generateBundle.call({}, {}, { [name]: chunk({ [at(name)]: 1 }) });
    return recordedInputs(cache).flatMap(({ outputs }) => Object.keys(outputs)).sort();
  };
  assert.deepEqual(run(['a.js', 'b.js', 'c.js']), ['a.js', 'b.js', 'c.js']);
  assert.deepEqual(run(['a.js']), ['a.js']);
  // regression: one recorded bundle of nine was enough.
  assert.throws(() => run(['a.js'], 2), /1 bundles are recorded in .*, and tsdown\.config\.ts has 2 configs/);
});

const repo = (file) => readFileSync(new URL(`../../${file}`, import.meta.url), 'utf8').replaceAll('\r\n', '\n');

test('regression: the runtime and its control UI write their notices, and the pack step checks them', () => {
  // regression: @seanhogg/builderforce-agents 2026.10.28 inlined React, Ink and smol-toml, and named none of them.
  const scripts = JSON.parse(repo('agent-runtime/package.json')).scripts;
  // After every step that copies a third-party file into dist/.
  const steps = scripts.build.split(' && ');
  const notices = steps.findIndex((step) => step.endsWith('scripts/write-third-party-notices.ts'));
  for (const copy of ['tsdown', 'copy-export-html-templates.ts', 'copy-tree-sitter-wasm.ts', 'copy-bfi-node-addons.ts']) {
    const at = steps.findIndex((step) => step.endsWith(copy));
    assert.ok(at >= 0 && at < notices, copy);
  }
  assert.match(repo('agent-runtime/tsdown.config.ts'), /recordInputs\(configs\.length\);[\s\S]*defineConfig\(configs\.map\(.*plugins: \[base\.plugins, record\]/);
  assert.match(repo('agent-runtime/ui/vite.config.ts'), /plugins: \[writeNotices\(/);
  for (const file of ['dist/THIRD_PARTY_NOTICES', 'dist/control-ui/THIRD_PARTY_NOTICES']) {
    assert.ok(repo('agent-runtime/scripts/release-check.ts').includes(`"${file}"`), file);
    assert.ok(repo('.github/workflows/agent-release.yml').includes(file), file);
  }
});
