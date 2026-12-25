/** The bfi notices copy step and the vendored packages' own copies, pinned. Run with plain `node --test`. */
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { BFI_NOTICES, copyBfiNotices } from './bfiNotices.mjs';
import { noticeProblems, vendorNotices } from './vendoredBuild.mjs';

const repoRoot = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..');

function withDirs(run) {
  const base = mkdtempSync(join(tmpdir(), 'bfi-notices-'));
  try {
    run({ from: mkdtempSync(join(base, 'from-')), to: join(base, 'out', 'bfi') });
  } finally {
    rmSync(base, { recursive: true, force: true });
  }
}

test('copies both notices, creating the output directory', () => {
  withDirs(({ from, to }) => {
    for (const name of BFI_NOTICES) writeFileSync(join(from, name), name);
    copyBfiNotices({ from, to });
    assert.deepEqual(readdirSync(to).sort(), [...BFI_NOTICES].sort());
  });
});

test('regression: a missing notice fails the build, the engine never ships without it', () => {
  withDirs(({ from, to }) => {
    writeFileSync(join(from, 'LICENSE'), 'x');
    assert.throws(() => copyBfiNotices({ from, to }), /THIRD_PARTY_NOTICES/);
  });
});

test('vendoring brings the notices along with LF endings, and --check catches an edited or missing one', () => {
  withDirs(({ from }) => {
    const vendored = mkdtempSync(join(dirname(from), 'vendored-'));
    for (const name of BFI_NOTICES) writeFileSync(join(from, name), `${name}\r\n`);
    const record = { notices: vendorNotices(from, vendored) };
    assert.equal(readFileSync(join(vendored, 'LICENSE'), 'utf8'), 'LICENSE\n');
    assert.deepEqual(noticeProblems(vendored, record), []);
    assert.equal(noticeProblems(vendored, {}).length, BFI_NOTICES.length);
    writeFileSync(join(vendored, 'LICENSE'), 'edited');
    rmSync(join(vendored, 'THIRD_PARTY_NOTICES'));
    assert.match(noticeProblems(vendored, record).join('\n'), /LICENSE: sha256[\s\S]*THIRD_PARTY_NOTICES: missing/);
  });
});

for (const name of ['bfi-web', 'bfi-node']) {
  test(`regression: packages/${name} lists its notices, and they name the upstream projects`, () => {
    const dir = join(repoRoot, 'packages', name);
    const { files } = JSON.parse(readFileSync(join(dir, 'package.json'), 'utf8'));
    for (const notice of BFI_NOTICES) assert.ok(files.includes(notice), `package.json files lacks ${notice}`);
    const text = readFileSync(join(dir, 'THIRD_PARTY_NOTICES'), 'utf8');
    for (const holder of ['The ggml authors', 'The llama.cpp authors', 'The ik_llama.cpp authors']) assert.ok(text.includes(holder), holder);
  });
}
