/**
 * The shared addon copy step (editor `out/`, agent runtime `dist/bfi-node/`), pinned. Run with plain `node --test`.
 */
import assert from 'node:assert/strict';
import { existsSync, mkdtempSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { copyBfiAddons } from './copyBfiAddons.mjs';

/** A minimal PE for x64: MZ, e_lfanew 0x80, "PE\0\0", machine 0x8664. */
function pe() {
  const b = Buffer.alloc(0x100);
  b.write('MZ', 0, 'latin1');
  b.writeUInt32LE(0x80, 0x3c);
  b.write('PE\0\0', 0x80, 'latin1');
  b.writeUInt16LE(0x8664, 0x84);
  return b;
}
/** An x64 ELF. */
function elf() {
  const b = Buffer.alloc(64);
  b.set([0x7f, 0x45, 0x4c, 0x46, 2, 1, 1], 0);
  b.writeUInt16LE(62, 18);
  return b;
}

function fixture() {
  const from = mkdtempSync(join(tmpdir(), 'bfi-from-'));
  const to = join(mkdtempSync(join(tmpdir(), 'bfi-to-')), 'dist', 'bfi-node');
  writeFileSync(join(from, 'bfi_node.win32-x64.node'), pe());
  writeFileSync(join(from, 'bfi_node.linux-x64.node'), elf());
  writeFileSync(join(from, 'index.js'), '// face');
  return { from, to, done: () => { rmSync(from, { recursive: true, force: true }); rmSync(join(to, '..', '..'), { recursive: true, force: true }); } };
}

test('copies every vendored addon, creating the output directory', () => {
  const { from, to, done } = fixture();
  try {
    assert.deepEqual(copyBfiAddons({ from, to }).sort(), ['bfi_node.linux-x64.node', 'bfi_node.win32-x64.node']);
    assert.deepEqual(readdirSync(to).sort(), ['bfi_node.linux-x64.node', 'bfi_node.win32-x64.node']);
  } finally {
    done();
  }
});

test('a platform target keeps only that addon and sweeps a stale one', () => {
  const { from, to, done } = fixture();
  try {
    copyBfiAddons({ from, to });
    assert.deepEqual(copyBfiAddons({ from, to, target: 'win32-x64' }), ['bfi_node.win32-x64.node']);
    assert.deepEqual(readdirSync(to), ['bfi_node.win32-x64.node']);
  } finally {
    done();
  }
});

test('the loader face is copied only when asked', () => {
  const { from, to, done } = fixture();
  try {
    copyBfiAddons({ from, to });
    assert.equal(existsSync(join(to, 'index.js')), false);
    copyBfiAddons({ from, to, withFace: true });
    assert.equal(existsSync(join(to, 'index.js')), true);
  } finally {
    done();
  }
});

test('regression: a mislabelled binary fails the copy, it is never shipped', () => {
  const { from, to, done } = fixture();
  try {
    writeFileSync(join(from, 'bfi_node.darwin-arm64.node'), elf());
    assert.throws(() => copyBfiAddons({ from, to }), /darwin/);
    assert.equal(existsSync(join(to, 'bfi_node.darwin-arm64.node')), false);
  } finally {
    done();
  }
});
