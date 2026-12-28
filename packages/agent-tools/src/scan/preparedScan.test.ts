import { expect, it, vi } from 'vitest';
import { runScanAction } from '../prefetch/scan.js';
import { scanPrepared, type ScanSource } from './tool.js';

it('regression: a host can offload the filtered scan without transferring its file provider', async () => {
  const text = "const x = fs.readFileSync('x');";
  const repo = {
    listFiles: async () => ({ ok: true, paths: ['src/a.ts', '../escape.ts', 'other.ts'] }),
    readFile: async () => ({ ok: true, content: text }),
  } as unknown as ScanSource;
  const args = { paths: ['src'], rules: ['sync-io'] };
  const compute = vi.fn(scanPrepared);
  const signal = new AbortController().signal;
  const offloaded = await runScanAction(args, repo, signal, compute);
  expect(compute).toHaveBeenCalledWith({ texts: new Map([['src/a.ts', text]]), scope: 'repo', rules: args.rules }, signal);
  expect(offloaded).toEqual(await runScanAction(args, repo, signal));
  expect(offloaded.data).toMatchObject({ ok: true, scanned: 1, total: 1 });
});
