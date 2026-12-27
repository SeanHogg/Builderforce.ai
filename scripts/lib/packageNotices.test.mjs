/** The notice text of a set of packages, and what must stop it. Run with plain `node --test`. */
// The API notice guard runs this suite as its entry point.
import './noticeContained.test.mjs';
import './noticeSources.test.mjs';
import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { noticedVersions } from './bundledPackages.mjs';
import { grammarNotices, WASMS_VERSION } from './grammarNotices.mjs';
import { ACCEPTED, CHOICES, CONTAINED, REFUSED, SUPPLIED, VENDORED } from './noticeChoices.mjs';
import { OWN_CONTENTS } from './ownPackageContents.mjs';
import { ownContents } from './ownPackages.mjs';
import { containedNotices, declaredLicence, installedWithoutLicence, isAccepted, packageNotice, refusedReason, renderNotices, vendoredNotices } from './packageNotices.mjs';
import { textSha256 } from './textHash.mjs';

const root = mkdtempSync(join(tmpdir(), 'package-notices-'));
after(() => rmSync(root, { recursive: true, force: true }));

/** A package folder; `files` are written beside its package.json. */
function folder(manifest, files = {}, at = manifest.name.replace('/', '+')) {
  const dir = join(root, at);
  mkdirSync(dir, { recursive: true });
  for (const [name, text] of Object.entries({ 'package.json': JSON.stringify({ version: '1.0.0', license: 'MIT', ...manifest }), ...files })) writeFileSync(join(dir, name), text);
  return dir;
}

test('regression: one licence text stands once with every package under it, and no copyright line is merged', () => {
  const same = { LICENSE: 'MIT\r\nCopyright (c) A\r\n' };
  const notices = [folder({ name: 'b' }, same), folder({ name: 'a', repository: 'git+https://github.com/x/a.git' }, { LICENSE: 'MIT\nCopyright (c) A\n' }), folder({ name: 'c' }, { LICENSE: 'MIT\nCopyright (c) B\n' })].map((dir) => packageNotice(dir).notice);
  const text = renderNotices('Intro', notices);
  assert.equal(text.split('Copyright (c) A').length, 2);
  assert.equal(text.split('Copyright (c) B').length, 2);
  assert.deepEqual([...noticedVersions(text)], [['a', '1.0.0'], ['b', '1.0.0'], ['c', '1.0.0']]);
  assert.match(text, /^a 1\.0\.0: https:\/\/github\.com\/x\/a$/m);
  assert.equal(renderNotices('Intro', [...notices].reverse()), text);
});

test('regression: NOTICE and other notice files go in with the licence; code named like one does not', () => {
  const { notice } = packageNotice(folder({ name: 'apache', license: 'Apache-2.0' }, { LICENSE: 'Apache', NOTICE: 'Copyright Foundation', 'ThirdPartyNotices.txt': 'inside', 'license.js': 'code', 'notice.d.ts': 'code' }));
  assert.deepEqual(notice.texts, ['Apache', 'Copyright Foundation', 'inside']);
});

test('regression: a package without a licence file stops the build by name', () => {
  assert.match(packageNotice(folder({ name: 'bare' }), { supplied: [] }).problems.join(), /^bare 1\.0\.0 carries no licence file/);
});

test('regression: a NOTICE, a list of others\' licences or an empty file is not a package\'s licence', () => {
  const files = { NOTICE: 'Copyright X', 'ThirdPartyNotices.txt': 'others', LICENSE: ' \n' };
  const dir = folder({ name: 'noticed' }, files);
  assert.match(packageNotice(dir, { supplied: [] }).problems.join(), /noticed 1\.0\.0 carries no licence file/);
  const entry = { name: 'noticed', version: '1.0.0', texts: [{ file: 'f', url: 'https://up/LICENSE', sha256: textSha256('MIT') }] };
  assert.deepEqual(packageNotice(dir, { supplied: [entry], read: () => 'MIT' }).notice.texts, ['MIT', 'Copyright X', 'others']);
  folder({ name: 'noticed' }, files, 'shipped-notice/noticed');
  assert.deepEqual(installedWithoutLicence(join(root, 'shipped-notice')).map(({ name }) => name), ['noticed']);
});

test('regression: a LICENSE or LICENSES folder is read, not opened as a file', () => {
  folder({ name: 'folder' }, { 'MIT.txt': 'MIT, Copyright F' }, 'folder/LICENSES');
  const { notice, problems } = packageNotice(folder({ name: 'folder' }), { supplied: [] });
  assert.deepEqual([problems, notice.texts], [[], ['MIT, Copyright F']]);
});

test('regression: a GNU licence text under another declaration stops the build', () => {
  // regression: only the declaration was read, so a GPL text under "MIT" passed.
  const files = { LICENSE: 'GNU GENERAL PUBLIC LICENSE\nVersion 3' };
  assert.match(packageNotice(folder({ name: 'mislabelled' }, files)).problems.join(), /declares MIT, and its licence file is or contains a GNU licence/);
  const choice = { name: 'mislabelled', expression: 'MIT', statement: 's', reason: 'r' };
  assert.deepEqual(packageNotice(folder({ name: 'mislabelled' }, files), { choices: [choice] }).problems, []);
});

test('regression: a package of ours without notices needs a table entry that still holds', () => {
  // regression: builderforce-webcontainers carries drizzle-orm in its process worker, and passed because it is ours.
  const dir = folder({ name: '@seanhogg/box', version: '2.0.0' }, { 'LICENSE-inner': 'Copyright Inner' });
  const run = (contents, read = { unmapped: [], unrecognised: [] }) => ownContents(dir, read, contents);
  assert.match(run([]).problems.join(), /@seanhogg\/box 2\.0\.0 carries no THIRD_PARTY_NOTICES.*does not say/);
  const nothing = { name: '@seanhogg/box', nothing: 'why' };
  assert.deepEqual(run([nothing]).problems, []);
  assert.match(run([nothing], { unmapped: ['@seanhogg/box'], unrecognised: [] }).problems.join(), /no longer show/);
  assert.match(run([nothing], { unmapped: [], unrecognised: ['@seanhogg/box: ../../other/a.ts'] }).problems.join(), /no longer show/);
  assert.deepEqual(run([{ ...nothing, version: '2.0.0' }], { unmapped: ['@seanhogg/box'], unrecognised: [] }).problems, []);
  assert.match(run([{ ...nothing, version: '1.0.0' }]).problems.join(), /was read for 1\.0\.0: look again/);
  const inside = [{ name: 'inner', version: '3.0.0', url: 'https://i', files: ['LICENSE-inner'] }];
  assert.deepEqual(run([{ name: '@seanhogg/box', version: '2.0.0', inside }]).notices.map(({ name, texts }) => [name, texts]), [['inner', ['Copyright Inner']]]);
});

test('regression: builderforce-webcontainers brings its own notices, so no table speaks for it', () => {
  // regression: it carried drizzle-orm and others without a word until 2026.11.74, and OWN_CONTENTS had to list them for one version.
  assert.deepEqual(OWN_CONTENTS.filter(({ name }) => name.startsWith('@seanhogg/builderforce-webcontainers')), []);
  for (const own of OWN_CONTENTS) assert.ok(own.nothing ? !own.inside : own.version && own.inside.every((part) => part.texts?.length || part.files?.length), own.name);
});

test('regression: a supplied text counts for one version and one hash only', () => {
  const dir = folder({ name: 'without' });
  const entry = { name: 'without', version: '1.0.0', texts: [{ file: 'f', url: 'https://up/LICENSE', sha256: textSha256('MIT\nCopyright U\n') }] };
  const run = (supplied, text = 'MIT\r\nCopyright U\r\n') => packageNotice(dir, { supplied: [supplied], read: () => text });
  assert.deepEqual(run(entry).problems, []);
  assert.match(run(entry).notice.remarks.join(), /https:\/\/up\/LICENSE/);
  assert.match(run({ ...entry, version: '0.9.0' }).problems.join(), /has the text of 0\.9\.0/);
  assert.match(run(entry, 'MIT\n').problems.join(), /is not the pinned text/);
});

test('regression: a package that publishes no licence text is listed with its declaration, author and link, for one version', () => {
  const manifest = { name: 'textless', repository: 'x/textless' };
  const entry = { name: 'textless', version: '1.0.0', declared: { expression: 'MIT', by: 'A. Author' }, texts: [] };
  const run = (changes = {}) => packageNotice(folder({ ...manifest, ...changes }), { supplied: [entry], choices: [] });
  const { notice, problems } = run();
  assert.deepEqual(problems, []);
  const text = renderNotices('Intro', [notice]);
  assert.deepEqual([...noticedVersions(text)], [['textless', '1.0.0']]);
  assert.match(text, /^textless 1\.0\.0: https:\/\/github\.com\/x\/textless\n {2}Licensed under MIT, by its package\.json\. By A\. Author\. It publishes no licence text\.$/m);
  assert.match(run({ version: '1.0.1' }).problems.join(), /has the text of 1\.0\.0: compare it again/);
  assert.match(run({ license: 'ISC' }).problems.join(), /declares ISC; SUPPLIED .* was decided for MIT/);
});

test('regression: a package bundled in two versions has a supplied text for each', () => {
  const entry = (version) => ({ name: 'twice', version, texts: [{ file: version, url: `https://up/${version}`, sha256: textSha256(version) }] });
  const options = { supplied: [entry('1.0.0'), entry('2.0.0')], read: (file) => file };
  assert.deepEqual(packageNotice(folder({ name: 'twice', version: '2.0.0' }), options).notice.texts, ['2.0.0']);
  assert.match(packageNotice(folder({ name: 'twice', version: '3.0.0' }), options).problems.join(), /has the text of 1\.0\.0 and 2\.0\.0/);
});

test('regression: a script copied into our sources is known by its bytes, and any other file there stops the build', () => {
  // regression: the agent runtime published highlight.js and marked without their licences.
  const known = vendoredNotices(fileURLToPath(new URL('../../agent-runtime/src/auto-reply/reply/export-html/vendor', import.meta.url)));
  assert.deepEqual(known.problems, []);
  assert.deepEqual(known.notices.map(({ name }) => name), ['highlight.js', 'marked']);
  const dir = folder({ name: 'scripts' }, { 'marked.min.js': 'newer' });
  assert.equal(vendoredNotices(dir).problems.length, 2);
});

test('regression: a licence nobody accepted stops the build, and a choice covers one package under one expression', () => {
  const copyleft = folder({ name: 'left', license: '(MPL-2.0 OR Apache-2.0)' }, { LICENSE: 'text', 'LICENSE-MPL': 'mpl' });
  assert.match(packageNotice(copyleft, { choices: [] }).problems.join(), /declares \(MPL-2\.0 OR Apache-2\.0\), which nobody accepted/);
  const choice = { name: 'left', expression: '(MPL-2.0 OR Apache-2.0)', statement: 'Used under Apache-2.0.', reason: 'r', omit: ['LICENSE-MPL'] };
  const chosen = packageNotice(copyleft, { choices: [choice] });
  assert.deepEqual([chosen.problems, chosen.notice.texts, chosen.notice.remarks], [[], ['text'], ['Used under Apache-2.0.']]);
  assert.match(packageNotice(copyleft, { choices: [{ ...choice, expression: 'MPL-2.0' }] }).problems.join(), /was decided for MPL-2\.0/);
  assert.match(packageNotice(copyleft, { choices: [{ ...choice, sha256: 'other' }] }).problems.join(), /licence file is not the one/);
  assert.equal(packageNotice(folder({ name: 'none', license: undefined }, { LICENSE: 'text' }), { choices: [] }).problems.length, 1);
});

test('expressions: every named licence must be accepted; the old manifest forms are read', () => {
  assert.ok(isAccepted('(MIT AND Zlib)'));
  assert.ok(!isAccepted('MIT OR GPL-3.0'));
  assert.ok(!isAccepted(''));
  assert.equal(declaredLicence({ license: { type: 'MIT' } }), 'MIT');
  assert.equal(declaredLicence({ licenses: [{ type: 'MIT' }, { type: 'GPL-2.0' }] }), 'MIT AND GPL-2.0');
  assert.equal(declaredLicence({}), null);
});

test('regression: our own package adds the notices it carries, never our LICENSE', () => {
  const dir = folder({ name: '@seanhogg/own' }, { LICENSE: 'ours', THIRD_PARTY_NOTICES: 'OpenClaw' });
  assert.deepEqual(packageNotice(dir).notice.texts, ['OpenClaw']);
  assert.deepEqual(packageNotice(folder({ name: '@builderforce/plain' }, { LICENSE: 'ours' })), { notice: null, problems: [] });
});

test('regression: what a package carries inside is named for the version it was read in', () => {
  const [entry] = CONTAINED;
  const host = { name: entry.inside.name, version: entry.inside.version };
  assert.deepEqual(containedNotices([host]).problems, []);
  assert.equal(containedNotices([host]).notices[0].name, entry.name);
  assert.match(containedNotices([{ ...host, version: '99.0.0' }]).problems.join(), /look again/);
});

test('regression: a shipped node_modules is searched for packages without a licence file', () => {
  const nodeModules = join(root, 'shipped');
  folder({ name: 'fine' }, { LICENSE: 'x' }, 'shipped/fine');
  folder({ name: '@s/lacking' }, {}, 'shipped/@s/lacking');
  folder({ name: 'nested' }, { 'README.md': 'x' }, 'shipped/fine/node_modules/nested');
  assert.deepEqual(installedWithoutLicence(nodeModules).map(({ name }) => name).sort(), ['@s/lacking', 'nested']);
});

test('regression: every grammar the extractor uses has its own licence, for the wasm package it was read in', () => {
  // regression: the wasm package carries only its own licence, and 14 grammars shipped without theirs.
  const repo = new URL('../../', import.meta.url);
  const grammars = readFileSync(new URL('packages/code/src/parse/grammars.ts', repo), 'utf8');
  const wasms = [...new Set([...grammars.matchAll(/wasm: "(tree-sitter-\w+\.wasm)"/g)].map(([, name]) => name))];
  assert.ok(wasms.length >= 14, String(wasms.length));
  const options = { codePackage: new URL('packages/code', repo).pathname.replace(/^\/(\w:)/, '$1'), wasmsVersion: WASMS_VERSION };
  const { notices, problems } = grammarNotices(wasms, options);
  assert.deepEqual(problems, []);
  assert.ok(notices.every(({ texts }) => /Copyright \(c\)/.test(texts[0])));
  assert.match(grammarNotices(['tree-sitter-new.wasm'], options).problems.join(), /tree-sitter-new\.wasm has no licence/);
  assert.match(grammarNotices([], { ...options, wasmsVersion: '9.9.9' }).problems.join(), /is 9\.9\.9/);
});

test('the decisions are complete: a reason each, no licence family, every supplied text pinned and used', () => {
  for (const choice of CHOICES) {
    assert.ok(choice.reason && choice.statement && choice.expression !== undefined, choice.name);
    assert.ok(choice.expression !== null || choice.sha256 || SUPPLIED.some(({ name }) => name === choice.name), choice.name);
  }
  assert.ok(!ACCEPTED.some((name) => /GPL|MPL|EPL|CDDL|Unlicense/.test(name)));
  const dir = new URL('./noticeTexts/', import.meta.url);
  const inside = OWN_CONTENTS.flatMap((entry) => entry.inside ?? []);
  const texts = [...SUPPLIED, ...CONTAINED, ...VENDORED, ...inside].flatMap((entry) => entry.texts ?? []);
  for (const { file, sha256 } of texts) assert.equal(textSha256(readFileSync(new URL(file, dir), 'utf8')), sha256, file);
  for (const { name, declared, texts: own } of SUPPLIED) assert.ok(own.length > 0 || (declared?.expression && declared.by), name);
  const used = new Set(texts.map(({ file }) => file));
  assert.deepEqual(readdirSync(dir).filter((file) => !used.has(file) && !file.startsWith('tree-sitter-')), []);
});

test('regression: a refused version stops the build with its reason, and the lockfile holds none', () => {
  // regression: isomorphic-git 1.35.0 to 1.44.15 declare MIT and carried a function under another licence, and the web app bundled 1.44.14.
  const [entry] = REFUSED;
  const problems = (version) => packageNotice(folder({ name: entry.name, version }, { LICENSE: 'MIT' }, `refused-${version}`)).problems;
  for (const version of [entry.from, '1.38.6', '1.44.14', entry.to]) assert.match(problems(version).join(), /is refused: .*LGPL-3\.0-or-later/, version);
  for (const version of ['1.34.2', '1.44.16', '1.45.16']) assert.deepEqual(problems(version), [], version);
  const lock = readFileSync(fileURLToPath(new URL('../../pnpm-lock.yaml', import.meta.url)), 'utf8');
  const locked = [...lock.matchAll(/^ {2}'?((?:@[\w.-]+\/)?[\w.-]+)@(\d[\w.-]*)[^\n]*:/gm)];
  assert.ok(locked.length > 1000 && locked.some(([, name]) => name === entry.name));
  assert.deepEqual(locked.filter(([, name, version]) => refusedReason(name, version) !== null).map(([, name, version]) => `${name} ${version}`), []);
});
