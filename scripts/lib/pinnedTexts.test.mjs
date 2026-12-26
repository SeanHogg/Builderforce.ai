/** The pinned licence texts, and that the docs site and the native apps ship theirs. Run with plain `node --test`. */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { PINNED_TEXTS, pinnedTextProblems } from './pinnedTexts.mjs';
import { textSha256 } from './textHash.mjs';

const read = (file) => readFileSync(new URL(`../../${file}`, import.meta.url), 'utf8');

test('regression: a notice that lost an upstream line fails, even when every copy lost it', () => {
  // regression: the copies were compared only with each other, so an edit made to all of them passed.
  const pinned = { a: textSha256('Copyright X\nMIT\n'), b: textSha256('Copyright X\nMIT\n') };
  assert.deepEqual(pinnedTextProblems({ pinned, read: () => 'Copyright X\r\nMIT\r\n' }), []);
  assert.equal(pinnedTextProblems({ pinned, read: () => 'MIT\n' }).length, 2);
  assert.deepEqual(pinnedTextProblems({ pinned: { a: pinned.a }, read: () => null }), ['a is missing']);
});

test('regression: every pinned text in the repo is the pinned one', () => {
  assert.deepEqual(pinnedTextProblems({ read }), []);
});

test('regression: the docs site and the native apps ship the notice', () => {
  // regression: docs-site/ and apps/ had the file, but neither the site nor an app carried it.
  const shipped = Object.keys(PINNED_TEXTS);
  assert.ok(shipped.includes('docs-site/public/THIRD_PARTY_NOTICES.txt'));
  for (const page of ['reference/credits.md', 'zh-cn/reference/credits.md']) {
    assert.match(read(`docs-site/src/content/docs/${page}`), /\]\(\/docs\/THIRD_PARTY_NOTICES\.txt\)/, page);
  }
  const resources = 'shared/BuilderforceKit/Sources/BuilderforceKit/Resources';
  assert.ok(shipped.includes(`apps/${resources}/THIRD_PARTY_NOTICES.txt`));
  assert.ok(read('apps/android/app/build.gradle.kts').includes(`assets.srcDir(file("../../${resources}"))`));
  assert.match(read('apps/shared/BuilderforceKit/Package.swift'), /path: "Sources\/BuilderforceKit",\s+resources: \[\s+\.process\("Resources"\)/);
});

test('regression: the web app serves the notice', () => {
  // regression: its browser code contains the reasoning-tag parser ported from OpenClaw, and the site carried no notice.
  assert.ok(Object.hasOwn(PINNED_TEXTS, 'frontend/public/THIRD_PARTY_NOTICES.txt'));
});

test('regression: the notice names every ported file outside the three trees, and those files exist', () => {
  // regression: twelve files in packages/ came from OpenClaw, wholly or in part, and the notice named five.
  const listed = [...read('THIRD_PARTY_NOTICES').matchAll(/^- (\S+)/gm)].map(([, file]) => `packages/${file}`);
  assert.equal(listed.length, 14);
  for (const file of listed) assert.ok(read(file).length > 0, file);
  assert.match(read('README.md'), /\]\(\.\/THIRD_PARTY_NOTICES\)/);
});

test('regression: the published packages that bundle a ported file pack the notice', () => {
  // regression: brain-ui bundles agent-loop's reasoning-tag parser and packed no notice.
  for (const name of ['brain-embedded', 'brain-ui']) {
    assert.ok(Object.hasOwn(PINNED_TEXTS, `packages/${name}/THIRD_PARTY_NOTICES`), name);
    assert.ok(JSON.parse(read(`packages/${name}/package.json`)).files.includes('THIRD_PARTY_NOTICES'), name);
  }
});

test('regression: packaging the Mac app fails without the resource bundle that carries the notice', () => {
  // regression: a missing bundle was only a warning.
  const script = read('agent-runtime/scripts/package-mac-app.sh');
  assert.match(script, /for KIT_BUNDLE_NAME in BuilderforceKit_BuilderforceKit\.bundle /);
  assert.match(script, /echo "ERROR: BuilderforceKit resource bundle not found at \$KIT_BUNDLE" >&2\r?\n\s+exit 1/);
});
