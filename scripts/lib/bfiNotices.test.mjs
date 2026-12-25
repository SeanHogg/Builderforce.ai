/** The bfi notices copy step and the vendored packages' own copies, pinned. Run with plain `node --test`. */
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { BFI_NOTICES, copyBfiNotices } from './bfiNotices.mjs';
import { hashFile, noticeProblems, noticeSourceProblems, noticesRecord, revendorNotices, vendorNotices } from './vendoredBuild.mjs';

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

/** A stand-in for `sourceRepository`: the committed notices, their commit, and whether the files differ from it. */
const fakeSource = (committed, { commit = 'a'.repeat(40), dirty = false } = {}) => ({
  git: () => commit,
  state: () => ({ commit, dirty }),
  committed: (name) => committed?.[name] ?? null,
});

test('regression: vendored notices that upstream has changed, or that trace to no commit, fail the check', () => {
  // regression: SOURCE.json named commits without a THIRD_PARTY_NOTICES, and stale notices failed nothing.
  withDirs(({ from }) => {
    const vendored = mkdtempSync(join(dirname(from), 'vendored-'));
    const committed = Object.fromEntries(BFI_NOTICES.map((name) => [name, `${name}\n`]));
    for (const name of BFI_NOTICES) writeFileSync(join(from, name), committed[name]);
    const source = fakeSource(committed);
    const record = noticesRecord(source, from, vendored);
    assert.deepEqual(noticeSourceProblems(source, record), []);
    assert.deepEqual(noticeSourceProblems(fakeSource(null), record), [], 'no sibling checkout: nothing to compare with');
    assert.match(noticeSourceProblems(fakeSource({ ...committed, THIRD_PARTY_NOTICES: 'new\n' }), record).join('\n'), /THIRD_PARTY_NOTICES: .* newer/);
    assert.match(noticeSourceProblems(source, { notices: record.notices }).join('\n'), /no noticesCommit/);
    const dirty = noticesRecord(fakeSource(committed, { dirty: true }), from, vendored);
    assert.match(noticeSourceProblems(source, dirty).join('\n'), /uncommitted/);
  });
});

test('--notices replaces the notices record in place and keeps the rest; it refuses uncommitted notices', () => {
  withDirs(({ from }) => {
    const vendorDir = mkdtempSync(join(dirname(from), 'vendored-'));
    const recordPath = join(vendorDir, 'SOURCE.json');
    for (const name of BFI_NOTICES) writeFileSync(join(from, name), 'new\n');
    writeFileSync(recordPath, JSON.stringify({ commit: 'c', notices: { LICENSE: 'old' }, noticesDirty: true, platforms: {} }));
    const fail = (message) => { throw new Error(message); };
    const options = { sourceRepo: from, vendorDir, recordPath, fail };
    assert.throws(() => revendorNotices(fakeSource(null, { dirty: true }), options), /uncommitted/);
    revendorNotices(fakeSource(null), options);
    const record = JSON.parse(readFileSync(recordPath, 'utf8'));
    assert.deepEqual(Object.keys(record), ['commit', 'notices', 'noticesCommit', 'platforms']);
    assert.equal(record.commit, 'c');
    assert.equal(record.notices.LICENSE, hashFile(join(vendorDir, 'LICENSE')));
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
