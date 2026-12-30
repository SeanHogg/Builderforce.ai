import { afterEach, describe, expect, it } from 'vitest';
import { spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';

const script = resolve(__dirname, '../../scripts/check-worker-size.mjs');

let dir: string | undefined;
afterEach(() => {
  if (dir) rmSync(dir, { recursive: true, force: true });
  dir = undefined;
});

const run = (bundleDir: string, target = script) =>
  spawnSync(process.execPath, [target], { env: { ...process.env, WORKER_BUNDLE_DIR: bundleDir }, encoding: 'utf8' });

describe('check-worker-size', () => {
  it('removes only the generated OpenNext handler text and keeps source locations and Worker code', () => {
    dir = mkdtempSync(join(tmpdir(), 'worker-maps-'));
    const js = 'export default {};\n//# sourceMappingURL=worker.js.map\n';
    const map = {
      version: 3, mappings: 'AAAA,ACAA', names: [],
      sources: ['../../.open-next/server-functions/default/frontend/handler.mjs', 'other/handler.mjs'],
      sourcesContent: ['generated server', 'original source'],
    };
    const file = join(dir, 'worker.js.map');
    writeFileSync(file, JSON.stringify(map));
    writeFileSync(join(dir, 'worker.js'), js);
    const result = run(dir, resolve(__dirname, '../../scripts/prepare-worker-maps.mjs'));
    expect(result.status).toBe(0);
    expect(JSON.parse(readFileSync(file, 'utf8'))).toEqual({ ...map, sourcesContent: [null, 'original source'] });
    expect(readFileSync(join(dir, 'worker.js'), 'utf8')).toBe(js);
  });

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
