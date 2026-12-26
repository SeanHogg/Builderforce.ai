/** The bfi notices copy step and the vendored packages' own copies, pinned. Run with plain `node --test`. */
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { BFI_NOTICES, copyBfiNotices, vendoredNotices } from './bfiNotices.mjs';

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

test('regression: notices that differ by platform all ship, or only those of the one platform that does', () => {
  withDirs(({ from, to }) => {
    for (const name of ['LICENSE', 'THIRD_PARTY_NOTICES.linux-x64', 'THIRD_PARTY_NOTICES.win32-x64']) writeFileSync(join(from, name), name);
    copyBfiNotices({ from, to });
    assert.deepEqual(readdirSync(to).sort(), ['LICENSE', 'THIRD_PARTY_NOTICES.linux-x64', 'THIRD_PARTY_NOTICES.win32-x64']);
    copyBfiNotices({ from, to, target: 'linux-x64' });
    assert.deepEqual(readdirSync(to).sort(), ['LICENSE', 'THIRD_PARTY_NOTICES.linux-x64'], 'the other one is removed');
    assert.throws(() => copyBfiNotices({ from, to, target: 'darwin-x64' }), /THIRD_PARTY_NOTICES\.darwin-x64/);
  });
});

test('one notices file ships for every target', () => {
  withDirs(({ from, to }) => {
    for (const name of BFI_NOTICES) writeFileSync(join(from, name), name);
    copyBfiNotices({ from, to, target: 'linux-x64' });
    assert.deepEqual(readdirSync(to).sort(), [...BFI_NOTICES].sort());
  });
});

for (const name of ['bfi-web', 'bfi-node']) {
  test(`regression: packages/${name} lists its notices, and they name the upstream projects`, () => {
    const dir = join(repoRoot, 'packages', name);
    const { files } = JSON.parse(readFileSync(join(dir, 'package.json'), 'utf8'));
    for (const notice of BFI_NOTICES) assert.ok(files.includes(notice), `package.json files lacks ${notice}`);
    const texts = vendoredNotices(dir).map((notices) => readFileSync(join(dir, notices), 'utf8'));
    assert.ok(texts.length > 0);
    for (const text of texts) for (const holder of ['The ggml authors', 'The llama.cpp authors', 'The ik_llama.cpp authors']) assert.ok(text.includes(holder), holder);
  });
}
