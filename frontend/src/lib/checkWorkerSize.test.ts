import { afterEach, describe, expect, it } from 'vitest';
import { spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';

const script = resolve(__dirname, '../../scripts/check-worker-size.mjs');

let dir: string | undefined;
afterEach(() => {
  if (dir) rmSync(dir, { recursive: true, force: true });
  dir = undefined;
});

const run = (bundleDir: string) =>
  spawnSync(process.execPath, [script], { env: { ...process.env, WORKER_BUNDLE_DIR: bundleDir }, encoding: 'utf8' });

describe('check-worker-size', () => {
  it('regression: measures the wrangler dry-run bundle (OpenNext), passing a small one', () => {
    dir = mkdtempSync(join(tmpdir(), 'worker-size-'));
    mkdirSync(join(dir, 'nested'));
    writeFileSync(join(dir, 'worker.js'), 'export default { fetch() { return new Response("ok"); } };\n');
    writeFileSync(join(dir, 'nested', 'chunk.mjs'), 'export const a = 1;\n');

    const result = run(dir);

    expect(result.status).toBe(0);
  });

  it('regression: fails with a pointer to cf-build when no bundle was produced', () => {
    const result = run(join(tmpdir(), 'no-such-worker-bundle'));

    expect(result.status).toBe(1);
    expect(result.stderr).toContain('cf-build');
  });
});
