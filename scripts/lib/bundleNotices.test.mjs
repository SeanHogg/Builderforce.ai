/** The notices of an artefact's bundles, collected from their metafiles, and that every shipped build uses them. */
import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { after, test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { noticedPackages } from './bundledPackages.mjs';
import { bundleNotices, portedFiles } from './bundleNotices.mjs';
import { ACCEPTED, CONTAINED } from './noticeChoices.mjs';
import { UNDECIDED, UNMAPPED, undecidedParts, unmappedProblems } from './unmappedPackages.mjs';

const root = mkdtempSync(join(tmpdir(), 'bundle-notices-'));
after(() => rmSync(root, { recursive: true, force: true }));

function put(file, content) {
  const path = join(root, file);
  mkdirSync(dirname(path), { recursive: true });
  writeFileSync(path, typeof content === 'string' ? content : JSON.stringify(content));
}
const library = (dir, name, version, files = {}) => {
  put(`${dir}/package.json`, { name, version, license: 'MIT' });
  put(`${dir}/LICENSE`, `MIT, Copyright ${name}`);
  put(`${dir}/index.js`, '');
  for (const [file, content] of Object.entries(files)) put(`${dir}/${file}`, content);
};

put('THIRD_PARTY_NOTICES', 'Ported files:\n- loop/src/reasoning.ts (in part)\n\nOpenClaw, Copyright (c) 2025 Peter Steinberger\n');
put('packages/loop/package.json', { name: '@builderforce/loop' });
put('packages/loop/src/reasoning.ts', '');
put('packages/loop/src/other.ts', '');
library('node_modules/dep', 'dep', '1.0.0');
library('node_modules/holder/node_modules/dep', 'dep', '2.0.0');
library('node_modules/deep', 'deep', '3.0.0');
library('node_modules/copied', 'copied', '4.0.0', { 'out/a.wasm': '' });
put('packages/ui/package.json', { name: '@seanhogg/ui' });
put('packages/ui/dist/index.mjs', '');
put('packages/ui/dist/index.mjs.map', { sources: ['../../../node_modules/deep/index.js', '../../loop/src/reasoning.ts', '../src/a.ts'] });

/** Runs `inputs` through the plugin, as esbuild would, and returns the notices. */
function run(inputs, prepare = () => {}, options = {}) {
  const collector = bundleNotices({ product: 'The product', workingDir: root, repoRoot: root, ...options });
  const build = { initialOptions: {}, onEnd: (done) => { build.done = done; } };
  collector.plugin.setup(build);
  assert.equal(build.initialOptions.metafile, true);
  build.done({ metafile: { outputs: { 'out.js': { inputs: Object.fromEntries(inputs.map((input) => [input, { bytesInOutput: 1 }])) } } } });
  prepare(collector);
  collector.write(join(root, 'out.txt'));
  return readFileSync(join(root, 'out.txt'), 'utf8');
}

test('regression: shared repository scripts keep dependency and ported notices without treating the root as a dependency', () => {
  put('package.json', { name: 'private-workspace', private: true });
  put('scripts/rules.mjs', '');
  const text = run(['scripts/rules.mjs', 'node_modules/dep/index.js', 'packages/loop/src/reasoning.ts']);
  assert.ok(noticedPackages(text).has('dep'));
  assert.match(text, /Steinberger/);
  assert.doesNotMatch(text, /private-workspace/);
});

test('regression: two bundled versions of one package both stand in the notices', () => {
  const text = run(['node_modules/dep/index.js', 'node_modules/holder/node_modules/dep/index.js']);
  assert.match(text, /^dep 1\.0\.0, dep 2\.0\.0$/m);
});

test('regression: a bundle with a ported file carries the OpenClaw notice, found from the inputs', () => {
  // regression: the VSIX imports packages with files ported from OpenClaw and named it nowhere.
  assert.match(run(['packages/loop/src/reasoning.ts']), /Copyright \(c\) 2025 Peter Steinberger/);
  assert.doesNotMatch(run(['packages/loop/src/other.ts']), /Steinberger/);
});

test('regression: a linked package\'s dist is followed to what it was built from', () => {
  const text = run(['packages/ui/dist/index.mjs']);
  assert.ok(noticedPackages(text).has('deep'));
  assert.match(text, /Steinberger/);
});

test('regression: a copied file names its package, and notices shipped as another file are pointed to', () => {
  assert.ok(noticedPackages(run([], (collector) => collector.addCopied(join(root, 'node_modules/copied/out/a.wasm')))).has('copied'));
  put('packages/engine/package.json', { name: '@seanhogg/engine' });
  put('packages/engine/THIRD_PARTY_NOTICES', 'engine notices');
  put('packages/engine/index.js', '');
  const text = run(['packages/engine/index.js'], undefined, { elsewhere: { '@seanhogg/engine': 'bfi/THIRD_PARTY_NOTICES' } });
  assert.match(text, /@seanhogg\/engine: its notices are in bfi\/THIRD_PARTY_NOTICES/);
  assert.doesNotMatch(text, /engine notices/);
});

test('regression: the build fails naming every package it cannot settle', () => {
  put('node_modules/bare/package.json', { name: 'bare', version: '1.0.0', license: 'MIT' });
  put('node_modules/bare/index.js', '');
  put('node_modules/left/package.json', { name: 'left', version: '1.0.0', license: 'GPL-3.0' });
  put('node_modules/left/LICENSE', 'GPL');
  put('node_modules/left/index.js', '');
  assert.throws(() => run(['node_modules/bare/index.js', 'node_modules/left/index.js']), (error) => /bare 1\.0\.0 carries no licence/.test(error.message) && /left 1\.0\.0 declares GPL-3\.0/.test(error.message));
  put('packages/lost/package.json', { name: '@seanhogg/lost' });
  put('packages/lost/dist/index.js', '');
  put('packages/lost/dist/index.js.map', { sources: ['../../../node_modules/gone/index.js'] });
  assert.throws(() => run(['packages/lost/dist/index.js']), /gone[\\/]index\.js, which is not installed/);
});

test('regression: a module the package\'s browser field switches off is nothing, and any other unknown input stops by name', () => {
  // regression: esbuild's `(disabled):` inputs ended in a bare ENOENT.
  const inputs = ['node_modules/dep/index.js', '(disabled):node_modules/dep/node.js', '<define:process.env>', 'ours:catalog'];
  assert.deepEqual([...noticedPackages(run(inputs, undefined, { ownNamespaces: ['ours'] }))], ['dep']);
  assert.throws(() => run(inputs), /ours:catalog is bundled and is no file/);
  assert.throws(() => run(['node_modules/dep/absent.js']), /node_modules\/dep\/absent\.js is bundled and is no file/);
});

test('regression: what the build cannot look into is printed, and an unread source stops it', () => {
  const lines = [];
  const log = console.log;
  console.log = (line) => lines.push(line);
  try { run(['node_modules/dep/index.js']); } finally { console.log = log; }
  assert.match(lines.join('\n'), /without a usable source map:\n {2}dep$/m);
  library('node_modules/odd', 'odd', '1.0.0', { 'index.js.map': { sources: ['../../../elsewhere/x.ts'] } });
  assert.throws(() => run(['node_modules/odd/index.js']), /odd: \.\.\/\.\.\/\.\.\/elsewhere\/x\.ts names no package/);
  // webpack names the package itself; an accepted folder is accepted only as far as the source stays in it.
  library('node_modules/packed', 'packed', '1.0.0', { 'index.js.map': { sources: ['webpack://packed/./src/a.ts', 'webpack://packed/webpack/bootstrap'] } });
  assert.ok(noticedPackages(run(['node_modules/packed/index.js'])).has('packed'));
  library('node_modules/three-stdlib', 'three-stdlib', '1.0.0', { 'index.js.map': { sources: ['../../src/a.js', '../../src/../other/b.js'] } });
  assert.throws(() => run(['node_modules/three-stdlib/index.js']), (error) => /src\/\.\.\/other\/b\.js names no package/.test(error.message) && !/src\/a\.js/.test(error.message));
});

test('regression: a prebuilt file of ours without a source map or notices stops the build', () => {
  put('packages/opaque/package.json', { name: '@seanhogg/opaque', version: '1.0.0' });
  put('packages/opaque/dist/index.js', '');
  assert.throws(() => run(['packages/opaque/dist/index.js']), /@seanhogg\/opaque 1\.0\.0 carries no THIRD_PARTY_NOTICES/);
  library('node_modules/@seanhogg/installed', '@seanhogg/installed', '1.0.0');
  assert.throws(() => run(['node_modules/@seanhogg/installed/index.js']), /@seanhogg\/installed 1\.0\.0 carries no THIRD_PARTY_NOTICES/);
});

test('regression: our insights package holds our own source only, until a file without a source map is bundled', () => {
  // regression: its modules name our private packages, so the web app's build stopped; its replay files hold rrweb.
  const dir = 'node_modules/@seanhogg/builderforce-insights';
  put(`${dir}/package.json`, { name: '@seanhogg/builderforce-insights', version: '1.0.0' });
  put(`${dir}/dist/errors.mjs`, '');
  put(`${dir}/dist/errors.mjs.map`, { sources: ['../src/errors.ts', '../../packages/write-outbox/src/policy.ts'] });
  put(`${dir}/dist/player.js`, '');
  assert.doesNotThrow(() => run([`${dir}/dist/errors.mjs`]));
  assert.throws(() => run([`${dir}/dist/errors.mjs`, `${dir}/dist/player.js`]), /builderforce-insights 1\.0\.0: .* its source maps no longer show that/);
});

test('regression: only reviewed sibling sources of Insights 2026.11.33 are covered, per installation', () => {
  const name = '@seanhogg/builderforce-insights';
  const install = (parent, version) => {
    const dir = `${parent}/node_modules/${name}`;
    put(`${dir}/package.json`, { name, version });
    put(`${dir}/dist/errors.mjs`, '');
    return `${dir}/dist/errors.mjs`;
  };
  const current = install('web', '2026.11.33');
  const snippets = '../../interaction-contract/src/snippets.ts';
  const sources = [
    snippets,
    '../../write-outbox/src/classification.ts',
    '../../write-outbox/src/queueClass.ts',
    '../../write-outbox/src/classifyQueue.ts',
    '../../write-outbox/src/deadLetter.ts',
    '../../write-outbox/src/idempotency.ts',
    '../../write-outbox/src/policy.ts',
    '../../write-outbox/src/sealedBatch.ts',
    '../../write-outbox/src/outbox.ts',
  ];
  put(`${current}.map`, { sources });
  assert.doesNotThrow(() => run([current]));

  const next = install('other', '2026.11.34');
  put(`${next}.map`, { sources: [snippets] });
  assert.throws(() => run([next, current]), /snippets\.ts names no package/);
  for (const extra of [snippets + '.js', '../../write-outbox/src/unknown.ts', '../../write-outbox/src/../src/policy.ts']) {
    put(`${current}.map`, { sources: [...sources, extra] });
    assert.throws(() => run([current]), /names no package/);
  }
});

test('regression: a part whose notices are another file is named only when that file covers it', () => {
  const source = join(root, 'engine-notices');
  put('engine-notices', 'cocoa 0.25.0 MIT (helper)');
  assert.match(run([], (collector) => collector.addElsewhere({ name: 'helper', file: 'out/NOTICES', source })), /^helper: its notices are in out\/NOTICES\.$/m);
  assert.throws(() => run([], (collector) => collector.addElsewhere({ name: 'gone', file: 'out/NOTICES', source })), /engine-notices does not name gone/);
});

const repo = (file) => readFileSync(new URL(`../../${file}`, import.meta.url), 'utf8').replaceAll('\r\n', '\n');

const REPO = fileURLToPath(new URL('../../', import.meta.url));

test('regression: each ported file the VSIX and Rovr bundle brings the OpenClaw notice', () => {
  // regression: both bundled the reasoning parser and the sqlite code index, and carried the engine's notices only.
  const bundled = [
    'packages/agent-loop/src/reasoning.ts', 'packages/agent-tools/src/node-local-sqlite.ts', 'packages/agent-tools/src/workspaceCommandPolicy.ts',
    ...['schema', 'search', 'vector', 'write'].map((part) => `packages/agent-tools/src/node-code-index/sqlite-memory-${part}.ts`),
    'packages/agent-run/src/policy/compaction/memoryFlush.ts', 'packages/agent-run/src/policy/compaction/reserve.ts',
  ];
  const options = { workingDir: REPO, repoRoot: REPO };
  for (const file of bundled) assert.match(run([file], undefined, options), /Copyright \(c\) 2025 Peter Steinberger/, file);
  // Rovr reads these two as built packages: they bring the notice they pack.
  for (const name of ['brain-ui', 'brain-embedded']) assert.match(run([`packages/${name}/package.json`], undefined, options), /Peter Steinberger/, name);
  assert.doesNotMatch(run(['packages/agent-loop/package.json'], undefined, options), /Peter Steinberger/);
});

test('the root notice names ported files that exist', () => {
  const files = portedFiles(repo('THIRD_PARTY_NOTICES'));
  assert.ok(files.length > 0);
  for (const file of files) assert.ok(repo(file).length > 0, file);
});

test('regression: every build of the VSIX, Rovr and the session container is collected, and each package step checks the file', () => {
  const vscode = repo('clients/vscode/esbuild.mjs');
  const shipped = vscode.slice(vscode.indexOf('const buildShipped'), vscode.indexOf('notices.write('));
  // Only the helper itself and the harness/integration bundles, which never ship, build without the collector.
  assert.equal(shipped.match(/esbuild\.build\(/g).length, 2);
  assert.ok(shipped.match(/buildShipped\(/g).length >= 12);
  assert.match(repo('.github/workflows/release.yml'), /archive\.read\('extension\/out\/THIRD_PARTY_NOTICES'\)/);
  assert.match(repo('clients/chrome/build.mjs'), /plugins: \[[^\]]*notices\.plugin\]/);
  assert.match(repo('clients/chrome/package.mjs'), /\['LICENSE', NOTICES_FILE,[\s\S]*includes\('OpenClaw'\)/);
  assert.match(repo('api/session-container/buildPlugin.mjs'), /plugins: \[[^\]]*notices\.plugin\][\s\S]*notices\.write\(NOTICES_OUT\)/);
  assert.match(repo('api/session-container/Dockerfile'), /^RUN test -s plugins\/THIRD_PARTY_NOTICES$/m);
});

test('regression: the API is built and its licences are checked before the database is migrated', () => {
  // regression: the notices were generated by deploy:worker, after db:migrate, so a missing licence left a new schema under the old Worker.
  const release = repo('.github/workflows/release.yml');
  const deploy = release.slice(release.indexOf('- name: Migrate and deploy API'));
  const at = (text) => { const index = deploy.indexOf(text); assert.ok(index > 0, text); return index; };
  assert.ok(at('npm run build:worker-inputs') < at('npm run db:migrate') && at('npm run db:migrate') < at('wrangler deploy --var'));
  assert.match(JSON.parse(repo('api/package.json')).scripts['build:worker-inputs'], /gen:container && npm run build:session-plugin$/);
  const leg = /name: session plugin\n\s+run: npm run build:session-plugin\n\s+filters: (.*)\n/.exec(release);
  const installed = /filters: >-\n\s+(documents .*)\n\s+(api .*)\n/.exec(release.slice(release.indexOf('  deploy-api:')));
  assert.deepEqual(leg[1].split(' ').sort(), `${installed[1]} ${installed[2]}`.split(' ').sort());
});

test('regression: the webview writes the notices of its page and workers, and a change to them rebuilds it', () => {
  // regression: the VSIX notices left out media/webview, which bundles React, three and mermaid.
  const config = repo('clients/vscode/webview/vite.config.ts');
  assert.match(config, /writeNotices\(notices, path\.join\(OUT_DIR, NOTICES_FILE\)\), buildInputsStamp\(/);
  assert.match(config, /worker: .*collectInputs\(notices\.addMetafile\)\]/);
  assert.match(repo('.github/workflows/release.yml'), /archive\.read\('extension\/media\/webview\/THIRD_PARTY_NOTICES'\)/);
  const listed = [.../NOTICE_MODULES = \[([^\]]*)\]/.exec(repo('clients/vscode/webview/buildInputs.mjs'))[1].matchAll(/'([^']+)'/g)].map(([, name]) => name);
  const reached = new Set(['bundleNotices.mjs', 'rollupInputs.mjs']);
  for (const name of reached) for (const [, next] of repo(`scripts/lib/${name}`).matchAll(/from '\.\/([\w.]+)'/g)) reached.add(next);
  assert.deepEqual(listed, [...reached].sort());
});

test('regression: a source an installed package does not publish counts as that package', () => {
  // regression: brain-embedded's map names @babel/parser/src, which only Babel's repository has, and every build of it stopped.
  put('packages/parsed/package.json', { name: '@seanhogg/parsed' });
  put('packages/parsed/dist/index.js', '');
  put('packages/parsed/dist/index.js.map', { sources: ['../../../node_modules/deep/src/a.ts', '../../../node_modules/deep/src/b.ts', '../../../node_modules/@babel/babel-helper-x/src/c.ts'] });
  assert.ok(noticedPackages(run(['packages/parsed/dist/index.js'])).has('deep'));
});

test('regression: esbuild-wasm brings the licence of Go, also when one of our packages holds it', () => {
  // regression: its LICENSE.md is esbuild's own, and nothing named Go's wasm_exec.js or Node's parseArgs.
  library('node_modules/esbuild-wasm', 'esbuild-wasm', '0.24.2');
  assert.match(run(['node_modules/esbuild-wasm/index.js']), /^Go 1\.23\.1\n-+\n[^]*Copyright \(c\) 2009 The Go Authors/m);
  const dir = 'node_modules/@seanhogg/builderforce-webcontainers';
  put(`${dir}/package.json`, { name: '@seanhogg/builderforce-webcontainers', version: '2026.11.73' });
  put(`${dir}/index.js`, '');
  // Until 2026.11.74 it brought no notices, and nothing speaks for such a version any more.
  assert.throws(() => run([`${dir}/index.js`]), /builderforce-webcontainers 2026\.11\.73 carries no THIRD_PARTY_NOTICES/);
  put(`${dir}/THIRD_PARTY_NOTICES`, 'Go 1.23.1, Copyright (c) 2009 The Go Authors');
  assert.match(run([`${dir}/index.js`]), /^@seanhogg\/builderforce-webcontainers 2026\.11\.73[^]*Go 1\.23\.1, Copyright \(c\) 2009/m);
});

test('regression: a package that is only inside another one is named by the table, for the version it was read in', () => {
  // regression: mermaid's parser carries langium and chevrotain, which nobody installs, and Rovr's build stopped.
  library('node_modules/@mermaid-js/parser', '@mermaid-js/parser', '1.2.1', { 'index.js.map': { sources: ['../../../node_modules/langium/lib/a.js'] } });
  const names = noticedPackages(run(['node_modules/@mermaid-js/parser/index.js']));
  for (const name of ['langium', 'chevrotain', 'vscode-uri', 'path-browserify']) assert.ok(names.has(name), name);
  library('node_modules/@mermaid-js/parser', '@mermaid-js/parser', '9.9.9');
  assert.throws(() => run(['node_modules/@mermaid-js/parser/index.js']), (error) => /says what 1\.2\.0 and 1\.2\.1 carries inside: look again/.test(error.message) && /langium is inside @mermaid-js\/parser but not installed/.test(error.message));
});

test('regression: a package in a folder of another one brings its licence, and stops the build when it declares one without a text', () => {
  // regression: next/dist/compiled/react is React with its own LICENSE, and only next was named.
  library('node_modules/outer', 'outer', '5.0.0', { 'compiled/inner/lib/a.js': '', 'esm/package.json': { type: 'module' }, 'esm/a.js': '', 'compiled/bare/b.js': '' });
  put('node_modules/outer/compiled/inner/package.json', { name: 'inner', license: 'MIT' });
  put('node_modules/outer/compiled/inner/LICENSE', 'MIT, Copyright Inner');
  assert.match(run(['node_modules/outer/compiled/inner/lib/a.js', 'node_modules/outer/esm/a.js']), /^inner: https:\/\/www\.npmjs\.com\/package\/outer\n {2}Inside outer 5\.0\.0\.\n\nMIT, Copyright Inner$/m);
  put('node_modules/outer/compiled/bare/package.json', { name: 'bare-inner', license: 'MIT' });
  assert.throws(() => run(['node_modules/outer/compiled/bare/b.js']), /bare-inner, inside outer 5\.0\.0, declares MIT and carries no licence file/);
});

test('regression: a package in a folder of another one is held to the accepted licences, like an installed one', () => {
  // regression: next/dist/compiled/* only stopped the build without a licence file, so MPL or GPL code there passed.
  const inside = (name, license) => {
    library('node_modules/outer', 'outer', '5.0.0', { [`compiled/${name}/a.js`]: '', [`compiled/${name}/LICENSE`]: 'A licence text' });
    put(`node_modules/outer/compiled/${name}/package.json`, { name, license });
    return () => run([`node_modules/outer/compiled/${name}/a.js`]);
  };
  assert.throws(inside('mozilla', 'MPL-2.0'), /mozilla \(inside outer 5\.0\.0\) declares MPL-2\.0, which nobody accepted: ask, then add it to scripts\/lib\/noticeChoices\.mjs/);
  assert.throws(inside('silent', undefined), /silent \(inside outer 5\.0\.0\) declares no licence, which nobody accepted/);
  // A decision is for one text: next's React has CHOICES entries, and this file is another one.
  assert.throws(inside('react-builtin', undefined), /react-builtin \(inside outer 5\.0\.0\): its licence file is not the one CHOICES/);
  // One list for both: what ACCEPTED allows for an installed package passes in a folder too.
  for (const accepted of ACCEPTED) assert.doesNotThrow(inside('allowed', accepted), accepted);
});

test('regression: a package without a source map stops the build until its version was read', () => {
  // regression: such a package was only printed as "nothing inside these was looked for", and the build went on.
  library('node_modules/closed', 'closed', '1.0.0');
  const closed = (options) => () => run(['node_modules/closed/index.js'], undefined, options);
  // The table counts by default wherever the repository's own notices are made.
  assert.throws(closed({ repoRoot: REPO }), /closed 1\.0\.0 has bundled files without a usable source map \(index\.js\): .*UNMAPPED in scripts\/lib\/unmappedPackages\.mjs/);
  assert.throws(closed({ unread: [{ contains: 'nothing', packages: ['closed 0.9.0'] }] }), /closed 1\.0\.0 has .*, which was read for 0\.9\.0/);
  assert.doesNotThrow(closed({ unread: [{ contains: 'nothing', packages: ['closed 1.0.0'] }] }));
  // layout-base 2.0.1 carries JamaJS and 1.0.2, bundled beside it, does not: a version read as clean raises no "look again".
  library('node_modules/older', 'layout-base', '1.0.2');
  const older = (unread) => () => run(['node_modules/older/index.js'], undefined, { unread });
  assert.throws(older([{ contains: 'nothing', packages: ['layout-base 1.0.1'] }]), /layout-base is 1\.0\.2; CONTAINED [^\n]* look again/);
  assert.throws(older([{ contains: 'read', packages: ['layout-base 1.0.2'] }]), /CONTAINED .*look again/);
  assert.doesNotThrow(older(UNMAPPED));
  // Our own packages say themselves what is in them (OWN_CONTENTS).
  put('node_modules/@seanhogg/ours/package.json', { name: '@seanhogg/ours', version: '1.0.0' });
  library('node_modules/holds', 'holds', '2.0.0');
  const files = new Map([['node_modules/@seanhogg/ours', ['a.js']], ['node_modules/holds', ['index.js']]].map(([dir, names]) => [join(root, dir), names]));
  assert.match(unmappedProblems(files, []).join('\n'), /^holds 2\.0\.0 has [^\n]*$/);
});

test('regression: a part named in CONTAINED does not count as having read the whole package', () => {
  const [{ inside }] = CONTAINED;
  library('node_modules/part-only', inside.name, inside.version);
  const files = new Map([[join(root, 'node_modules/part-only'), ['index.js']]]);
  const others = UNMAPPED.map((entry) => ({ ...entry, packages: entry.packages.filter((name) => name !== `${inside.name} ${inside.version}`) }));
  assert.equal(unmappedProblems(files, others).length, 1);
  assert.deepEqual(unmappedProblems(files, [{ contains: 'read', packages: [`${inside.name} ${inside.version}`] }]), []);
});

test('every entry of UNMAPPED says what is inside, and names a package and version once', () => {
  const packages = UNMAPPED.flatMap((entry) => entry.packages);
  assert.equal(new Set(packages).size, packages.length);
  for (const name of packages) assert.match(name, /^(@[\w.-]+\/)?[\w.-]+ \d+\.\d+\.\d+\S*$/);
  for (const { contains } of UNMAPPED) assert.ok(contains.length > 0);
});

test('a part nobody decided on is named while its package is bundled, and at no other version', () => {
  put('node_modules/open/package.json', { name: 'open', version: '1.0.0' });
  const files = new Map([[join(root, 'node_modules/open'), ['index.js']]]);
  assert.deepEqual(undecidedParts(files, [{ package: 'open 1.0.0', part: 'a function' }, { package: 'open 2.0.0', part: 'another' }]), ['open 1.0.0: a function']);
  // A bundle with an undecided part is one whose package was read: UNMAPPED must know it too.
  const read = UNMAPPED.flatMap(({ packages }) => packages);
  for (const entry of UNDECIDED) assert.ok(read.includes(entry.package), entry.package);
});

test('regression: a bundle that ships no notices file stops the build when third-party code gets in', () => {
  const check = (...inputs) => () => {
    const collector = bundleNotices({ product: 'a.js', workingDir: root, repoRoot: root });
    collector.addMetafile({ outputs: { 'a.js': { inputs: Object.fromEntries(inputs.map((input) => [input, { bytesInOutput: 1 }])) } } });
    collector.expectNone();
  };
  assert.doesNotThrow(check('packages/loop/src/other.ts'));
  assert.throws(check('packages/loop/src/other.ts', 'node_modules/dep/index.js'), /a\.js ships no notices file, and it now contains dep: /);
  assert.throws(check('packages/loop/src/reasoning.ts'), /it now contains Code ported from OpenClaw/);
});

test('regression: the standalone torch module carries its licence and memory-engine notices as inert lines', () => {
  const file = join(root, 'extension.js');
  const code = 'export const torch = true;';
  const engine = '@seanhogg/builderforce-memory-engine';
  const input = `node_modules/${engine}`;
  library(input, engine, '2026.10.70', { 'NOTICE.md': 'Memory attribution */\rnext\u2028line\u2029last' });
  put('LICENSE', 'MIT\r\nCopyright holder');
  put('extension.js', code);
  const collector = bundleNotices({ product: 'extension.js', workingDir: root, repoRoot: root });
  collector.addMetafile({ outputs: { 'extension.js': { inputs: { [`${input}/index.js`]: { bytesInOutput: 1 } } } } });
  collector.write(file, { inlineJavaScript: true });
  const [original, ...lines] = readFileSync(file, 'utf8').slice(0, -1).split(/[\r\n\u2028\u2029]/u);
  assert.equal(original, code);
  assert.ok(lines.every((line) => line.startsWith('// | ')));
  const notice = lines.map((line) => line.slice(5)).join('\n');
  assert.match(notice, /LICENSE\nMIT\nCopyright holder/);
  assert.ok(notice.includes(engine));
  assert.match(notice, /Memory attribution \*\/\nnext\nline\nlast/);
  collector.add({ notices: [], problems: ['missing licence'] });
  assert.throws(() => collector.write(file, { inlineJavaScript: true }), /missing licence/);
  assert.match(repo('frontend/scripts/build-training-extension.mjs'), /plugins: \[notices\.plugin\][^]*^notices\.write\(.*inlineJavaScript: true/m);
});

test('regression: a nested package cannot override a refused version with its MIT declaration', () => {
  const dir = 'node_modules/host/compiled/git';
  library('node_modules/host', 'host', '1.0.0');
  for (const version of ['1.44.15', undefined]) {
    library(dir, 'isomorphic-git', version);
    assert.throws(() => run([dir + '/index.js']), /isomorphic-git .*is refused.*REFUSED/);
  }
  put('node_modules/host/silent/package.json', { name: 'isomorphic-git', version: '1.44.15' });
  put('node_modules/host/silent/index.js', '');
  assert.throws(() => run(['node_modules/host/silent/index.js']), /isomorphic-git .*is refused.*REFUSED/);
  library(dir, 'isomorphic-git', '1.44.16');
  assert.doesNotThrow(() => run([dir + '/index.js']));
});
