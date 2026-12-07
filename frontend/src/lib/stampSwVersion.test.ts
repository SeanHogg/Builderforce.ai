import { afterEach, describe, expect, it } from 'vitest';
import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';

const script = resolve(__dirname, '../../scripts/stamp-sw-version.js');

let dir: string | undefined;
afterEach(() => {
  if (dir) rmSync(dir, { recursive: true, force: true });
  dir = undefined;
});

describe('stamp-sw-version', () => {
  it('regression: stamps the service worker in the OpenNext assets directory, not the old .vercel output', () => {
    dir = mkdtempSync(join(tmpdir(), 'stamp-sw-'));
    mkdirSync(join(dir, '.open-next/assets'), { recursive: true });
    const sw = join(dir, '.open-next/assets/sw.js');
    writeFileSync(sw, "const BUILD_VERSION = '__BUILD_VERSION__';\n");

    execFileSync(process.execPath, [script], { cwd: dir });

    const stamped = readFileSync(sw, 'utf8');
    expect(stamped).not.toContain('__BUILD_VERSION__');
    expect(stamped).toMatch(/BUILD_VERSION = '\d[^']*-\d+'/);
  });
});
