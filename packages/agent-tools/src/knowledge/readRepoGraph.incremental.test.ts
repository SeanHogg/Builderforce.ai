import { describe, expect, it } from 'vitest';
import { memoryWorkspaceFs } from '../memoryWorkspaceFs.js';
import { capsOver, freshRepoMapPort, INVOICE_TREE, observedRepoMapPort } from './repoMapPort.test-util.js';
import { readRepoGraph } from './workspaceAnalysis.js';

const PATHS = Object.keys(INVOICE_TREE).sort();

describe('readRepoGraph over the held repo map', () => {
  it('regression: a second read of the same workspace after one edit re-extracts only the edited file, and builds what a fresh build does', async () => {
    const files = new Map(Object.entries(INVOICE_TREE));
    const caps = capsOver(memoryWorkspaceFs(files));
    const port = observedRepoMapPort();
    const first = await readRepoGraph({ caps, repoGraph: port });
    expect(port.passes).toHaveLength(1);
    expect([...port.passes[0]!.extracted].sort()).toEqual(PATHS);

    files.set('src/shared/tax.ts', 'export function vatRate(): number {\n  return 0.2;\n}\n');
    caps.reads.length = 0;
    const second = await readRepoGraph({ caps, repoGraph: port });
    expect(port.passes).toHaveLength(2);
    // Every listed file is still read (its stamp is its content); only the edited one is extracted again.
    expect(caps.reads.filter((p) => p.endsWith('.ts')).sort()).toEqual(PATHS);
    expect(port.passes[1]!.extracted).toEqual(['src/shared/tax.ts']);

    // The index-backed result is the one a fresh RepoGraphBuilder gives for the same tree (no createIndex ⇒ a fresh build).
    const fresh = await readRepoGraph({ caps: capsOver(memoryWorkspaceFs(new Map(files))), repoGraph: freshRepoMapPort });
    expect(JSON.stringify(second)).toBe(JSON.stringify(fresh));
    expect(JSON.stringify(second)).not.toBe(JSON.stringify(first));
  });

  it('regression: a line-ending-only change is a new stamp: the CRLF tree builds exactly what a clean build does', async () => {
    const files = new Map(Object.entries(INVOICE_TREE));
    const caps = capsOver(memoryWorkspaceFs(files));
    const port = observedRepoMapPort();
    await readRepoGraph({ caps, repoGraph: port });
    for (const [path, text] of Object.entries(INVOICE_TREE)) files.set(path, text.replace(/\n/g, '\r\n'));
    const crlf = await readRepoGraph({ caps, repoGraph: port });
    expect([...port.passes[1]!.extracted].sort()).toEqual(PATHS);
    const fresh = await readRepoGraph({ caps: capsOver(memoryWorkspaceFs(new Map(files))), repoGraph: freshRepoMapPort });
    expect(JSON.stringify(crlf)).toBe(JSON.stringify(fresh));
  });

  it('a read that is stopped closes its pass, so the next read still uses the held index', async () => {
    const caps = capsOver(memoryWorkspaceFs(new Map(Object.entries(INVOICE_TREE))));
    const port = observedRepoMapPort();
    const stop = new AbortController();
    stop.abort();
    expect(await readRepoGraph({ caps, repoGraph: port }, stop.signal)).toBeNull();
    await readRepoGraph({ caps, repoGraph: port });
    expect(port.passes).toHaveLength(2);
  });

  // regression: the pass was opened before `progress.plan`, outside the try that closes it, so a throwing plan left it open
  // and every later read of the scope fell back to a full fresh build.
  it('regression: a read whose progress.plan throws leaves the next read incremental', async () => {
    const files = new Map(Object.entries(INVOICE_TREE));
    const caps = capsOver(memoryWorkspaceFs(files));
    const port = observedRepoMapPort();
    await readRepoGraph({ caps, repoGraph: port });
    const throwing = { plan: () => { throw new Error('plan failed'); }, filesRead: () => undefined };
    await expect(readRepoGraph({ caps, repoGraph: port, progress: throwing as never })).rejects.toThrow('plan failed');

    files.set('src/shared/tax.ts', 'export function vatRate(): number {\n  return 0.2;\n}\n');
    await readRepoGraph({ caps, repoGraph: port });
    expect(port.passes).toHaveLength(2);
    expect(port.passes[1]!.extracted).toEqual(['src/shared/tax.ts']);
  });
});
