/** The helpers of the notice tables. Run with plain `node --test`. */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { APACHE_TEXT, published, raw, within } from './noticeSources.mjs';
import { textSha256 } from './textHash.mjs';

test('raw names one file of a repository at one ref', () => {
  assert.equal(raw('owner/repo', 'abc123', 'dir/LICENSE'), 'https://github.com/owner/repo/blob/abc123/dir/LICENSE');
});

test('published takes each text from the version it names', () => {
  assert.deepEqual(published('@s/p', '1.2.3', [['p.txt', 'hash', 'LICENSE']], 'why'), {
    name: '@s/p', version: '1.2.3', remark: 'why', texts: [{ file: 'p.txt', url: 'https://unpkg.com/@s/p@1.2.3/LICENSE', sha256: 'hash' }],
  });
});

test('within puts every part inside the one version, and leaves the parts as they were', () => {
  const parts = [{ name: 'a' }, { name: 'b' }];
  assert.deepEqual(within('host', '1.0.0', parts).map(({ name, inside }) => [name, inside]), [['a', { name: 'host', version: '1.0.0' }], ['b', { name: 'host', version: '1.0.0' }]]);
  assert.deepEqual(parts, [{ name: 'a' }, { name: 'b' }]);
});

test('the Apache text is the pinned one', () => {
  assert.equal(textSha256(readFileSync(new URL(`./noticeTexts/${APACHE_TEXT.file}`, import.meta.url), 'utf8')), APACHE_TEXT.sha256);
});
