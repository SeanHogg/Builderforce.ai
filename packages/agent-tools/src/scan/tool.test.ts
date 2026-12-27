import { expect, it, vi } from 'vitest';
import { buildCoreToolRegistry } from '../core-tools.js';
import { SCAN_ROW, SHARED_PREFETCH_ROWS, scanRunner } from '../prefetch/index.js';
import { scanWorkspace } from './tool.js';
import { scanRegistry } from './engine.js';
import type { CapabilityProvider } from '../capabilities.js';

const readFile = vi.fn(async () => ({ ok: true, content: "const x = fs.readFileSync('x');" }));
const repoRead = {
  listFiles: async () => ({ ok: true, paths: ['src/a.ts', 'dist/b.ts', '../escape.ts', 'other.ts'] }),
  readFile,
} as unknown as CapabilityProvider['repoRead'];

it('shares the filtered findings across the slash action and the core registry', async () => {
  expect(SHARED_PREFETCH_ROWS.filter(r => r.slash === '/scan')).toEqual([SCAN_ROW]);
  expect(SCAN_ROW).toMatchObject({ sideEffect: 'read', surfaces: ['vscode', 'onprem', 'cloud', 'web'] });
  const response = await scanRunner(() => repoRead).run('/scan scope=repo paths=src rules=sync-io', new AbortController().signal);
  const result = await buildCoreToolRegistry().dispatch('scan', { rules: ['sync-io'], paths: ['src'] }, {
    caps: { capabilities: new Set(['repo.read']), repoRead },
  });
  expect(response?.data).toEqual(result.data);
  expect(result.data).toMatchObject({ ok: true, scanned: 1, findings: [{ file: 'src/a.ts', ruleId: 'sync-io', line: 1 }] });
  expect(readFile.mock.calls).toEqual([['src/a.ts'], ['src/a.ts']]);
});

it('does not silently broaden invalid requests or claim diff coverage on a single snapshot', async () => {
  expect(scanRegistry()).toContainEqual(expect.objectContaining({ scope: 'diff', id: 'guard-removed' }));
  for (const args of [{ paths: ['../escape'] }, { rules: ['guard-removed'] }, { scope: 'unknown' }]) {
    expect(await scanWorkspace(args, repoRead)).toMatchObject({ data: { ok: false }, isError: true });
  }
});
