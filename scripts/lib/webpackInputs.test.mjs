/** What webpack bundled, read from its module graph, and that the web app's browser build writes it down. */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { test } from 'node:test';
import { webpackMetafile } from './webpackInputs.mjs';

const repo = (file) => readFileSync(new URL(`../../${file}`, import.meta.url), 'utf8').replaceAll('\r\n', '\n');
const file = (name) => resolve('/w/node_modules', name);
const module = (name, chunks = 1) => ({ chunks, nameForCondition: () => name });

test('regression: every file in a chunk is named, also those webpack joined into one module', () => {
  const joined = { chunks: 1, modules: new Set([module(file('a/index.js')), module(file('b/index.js'))]), nameForCondition: () => file('a/index.js') };
  const modules = new Set([joined, module(file('c/style.css')), module(file('dropped/index.js'), 0), module(null), { chunks: 1 }, module('ignored|x')]);
  const { outputs } = webpackMetafile({ modules, chunkGraph: { getNumberOfModuleChunks: ({ chunks }) => chunks } });
  assert.deepEqual(Object.keys(outputs.chunks.inputs).sort(), [file('a/index.js'), file('b/index.js'), file('c/style.css')].sort());
});

test('regression: the browser build of the web app writes the notices of its packages, and a visitor can find them', () => {
  // regression: the web app served no notice of any npm package in its chunks.
  assert.match(repo('frontend/next.config.js'), /if \(!isServer && !dev\) config\.plugins\.push\(\{ apply: [^\n]*writeWebNotices\(compilation\)/);
  const file = /'(THIRD_PARTY_\w+\.txt)'/.exec(repo('frontend/scripts/webNotices.mjs'))[1];
  const page = repo('frontend/src/app/legal/third-party/page.tsx');
  for (const name of [file, 'THIRD_PARTY_NOTICES.txt']) assert.ok(page.includes(`/${name}`), name);
  assert.ok(repo('frontend/.gitignore').includes(`/public/${file}\n`));
  for (const place of ['components/AppFooter.tsx', 'components/legal/CompliancePage.tsx', 'app/legal/compliance/page.tsx', 'app/sitemap.ts']) assert.match(repo(`frontend/src/${place}`), /\/legal\/third-party/, place);
  const pathsOf = (value, path = '') => (typeof value === 'object' ? Object.entries(value).flatMap(([key, inner]) => pathsOf(inner, `${path}.${key}`)) : [path]);
  const texts = ['en', 'zh', 'es', 'fr', 'de'].map((locale) => JSON.parse(repo(`frontend/src/i18n/messages/${locale}.json`)));
  for (const { legal, footer } of texts) {
    assert.deepEqual(pathsOf(legal.thirdParty), pathsOf(texts[0].legal.thirdParty));
    for (const text of [footer.thirdParty, legal.nav.thirdParty, legal.titles.thirdParty, legal.center.details.thirdParty]) assert.ok(text);
  }
});
