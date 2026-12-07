import { afterEach, describe, expect, it } from 'vitest';
import { createRequire } from 'node:module';
import { mkdirSync, mkdtempSync, rmSync, truncateSync, writeFileSync, existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const require = createRequire(import.meta.url);
const { MAX_ASSET_BYTES } = require('../../scripts/cloudflareAssetCap.cjs') as { MAX_ASSET_BYTES: number };
const { pruneOversizeOrtWasm } = require('../../scripts/prune-oversize-assets.cjs') as {
  pruneOversizeOrtWasm: (dir: string) => { name: string; size: number }[];
};

let dir: string | undefined;
afterEach(() => {
  if (dir) rmSync(dir, { recursive: true, force: true });
  dir = undefined;
});

function sparse(file: string, size: number) {
  writeFileSync(file, '');
  truncateSync(file, size);
}

describe('pruneOversizeOrtWasm', () => {
  it('regression: prunes only an over-cap ORT wasm under the OpenNext assets tree, nested or not', () => {
    dir = mkdtempSync(join(tmpdir(), 'prune-assets-'));
    mkdirSync(join(dir, 'ort'));
    sparse(join(dir, 'ort', 'ort-wasm-simd-threaded.jsep.wasm'), MAX_ASSET_BYTES + 1);
    sparse(join(dir, 'ort', 'ort-wasm-simd-threaded.wasm'), MAX_ASSET_BYTES);
    sparse(join(dir, 'other.wasm'), MAX_ASSET_BYTES + 1);

    const removed = pruneOversizeOrtWasm(dir);

    expect(removed.map((entry) => entry.name)).toEqual(['ort-wasm-simd-threaded.jsep.wasm']);
    expect(existsSync(join(dir, 'ort', 'ort-wasm-simd-threaded.jsep.wasm'))).toBe(false);
    expect(existsSync(join(dir, 'ort', 'ort-wasm-simd-threaded.wasm'))).toBe(true);
    expect(existsSync(join(dir, 'other.wasm'))).toBe(true);
  });

  it('returns nothing when the assets directory does not exist', () => {
    expect(pruneOversizeOrtWasm(join(tmpdir(), 'definitely-not-there-assets'))).toEqual([]);
  });
});
