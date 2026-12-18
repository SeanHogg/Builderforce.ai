/**
 * MEM-10: the repo map answers the same in the IDE and the browser. Each host contributes ONLY its real
 * file access through the ONE coding provider (`createRepoCapabilities`), and the map is read by the ONE
 * production reader (`readRepoGraph`, over `@builderforce/code/graph`'s `repoMapPort` and its held index):
 *
 *   • IDE     — `nodeWorkspaceFs` (the VS Code extension's, on-prem's and the workspace MCP's local disk);
 *   • browser — `memoryWorkspaceFs` (the canvas's in-browser file map, `frontend/src/lib/canvasBuildContext.ts`).
 */

import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { RepoGraph, type SerializedRepoGraph } from '@builderforce/code/graph';
import type { CapabilityProvider } from './capabilities.js';
import { capsOver, freshRepoMapPort, INVOICE_TREE, observedRepoMapPort, revision, type ObservedPass } from './knowledge/repoMapPort.test-util.js';
import { readRepoGraph, type RepoGraphPort } from './knowledge/workspaceAnalysis.js';
import { memoryWorkspaceFs } from './memoryWorkspaceFs.js';
import { nodeWorkspaceFs } from './node-workspace.js';

type Tree = Record<string, string>;

const BEFORE: Tree = {
  ...INVOICE_TREE,
  'node_modules/lib/index.ts': 'export function computeTotal() { return -1; }\n',
  '.cache/shadow.ts': 'export function computeTotal() { return -2; }\n',
  'dist/app.min.js': 'function computeTotal(){return -3}\n',
};

/** The edit: a signature change that moves the line, a rename, a duplicate name in another file, two ignored paths touched. */
const EDIT: Tree = {
  'src/billing/invoice.ts': "// Totals for the billing screen.\n// The discount is applied before tax.\nimport { vatRate } from '../shared/tax';\n\nexport function computeTotal(amount: number, discount: number): number {\n  return (amount - discount) * (1 + vatRate());\n}\n",
  'src/shared/tax.ts': 'export function vatRate(): number {\n  return 0.2;\n}\n',
  'src/legacy/invoice.ts': '// kept for the old export\nexport function computeTotal(): number {\n  return 0;\n}\n',
  'node_modules/lib/index.ts': 'export function vatRate() { return 9; }\n',
  '.cache/shadow.ts': 'export function vatRate() { return -2; }\n',
};
const IGNORED = ['node_modules/lib/index.ts', '.cache/shadow.ts', 'dist/app.min.js'];

const roots: string[] = [];

async function writeTree(root: string, tree: Tree): Promise<void> {
  for (const [path, content] of Object.entries(tree)) {
    await mkdir(dirname(join(root, path)), { recursive: true });
    await writeFile(join(root, path), content, 'utf8');
  }
}

/** The IDE host: a real directory on disk. */
async function ideHost(tree: Tree) {
  const root = await mkdtemp(join(tmpdir(), 'builderforce-repomap-parity-'));
  roots.push(root);
  await writeTree(root, tree);
  return { caps: capsOver(nodeWorkspaceFs(root)), edit: (changes: Tree) => writeTree(root, changes) };
}

/** The browser host: the canvas's in-memory file map, filled in REVERSE order (its listing order differs from the disk's). */
function browserHost(tree: Tree) {
  const files = new Map(Object.entries(tree).reverse());
  return { caps: capsOver(memoryWorkspaceFs(files)), edit: (changes: Tree) => { for (const [p, c] of Object.entries(changes)) files.set(p, c); } };
}

async function mapOf(caps: CapabilityProvider, port: RepoGraphPort): Promise<SerializedRepoGraph> {
  const graph = await readRepoGraph({ caps, repoGraph: port });
  if (!graph) throw new Error('no repo graph');
  return graph as SerializedRepoGraph;
}

/** What a lookup cites for `name`: symbol, path, line, signature and the revision the file was read at. */
function evidence(graph: SerializedRepoGraph, pass: ObservedPass, name: string) {
  return RepoGraph.fromJSON(graph).symbols
    .filter((s) => s.name === name)
    .map((s) => ({ symbol: s.name, path: s.path, line: s.line, signature: s.signature, revision: pass.revisions.get(s.path) }));
}

afterEach(async () => {
  for (const root of roots.splice(0)) await rm(root, { recursive: true, force: true });
});

describe('RepoMap host parity (MEM-10)', () => {
  it('builds the same RepoMap twice from the IDE and browser listings in different orders: symbols, links, ordering; ignored paths absent', async () => {
    const ide = await ideHost(BEFORE);
    const browser = browserHost(BEFORE);
    const idePort = observedRepoMapPort();
    const browserPort = observedRepoMapPort();
    const fromIde = await mapOf(ide.caps, idePort);
    const fromBrowser = await mapOf(browser.caps, browserPort);
    const again = await mapOf(browser.caps, browserPort);
    expect(JSON.stringify(fromBrowser)).toBe(JSON.stringify(fromIde));
    expect(JSON.stringify(again)).toBe(JSON.stringify(fromIde));
    expect(browserPort.passes[1]!.extracted).toEqual([]);
    const { graph } = RepoGraph.fromJSON(fromBrowser);
    const at = (p: string): number => graph.indexOf(p)!;
    expect(graph.edge(at('src/report.ts'), at('src/billing/invoice.ts'))).toBeGreaterThan(0);
    expect(graph.edge(at('src/billing/invoice.ts'), at('src/shared/tax.ts'))).toBeGreaterThan(0);
    for (const ignored of IGNORED) expect(graph.paths()).not.toContain(ignored);
    expect(evidence(fromIde, idePort.passes[0]!, 'computeTotal')).toEqual([{
      symbol: 'computeTotal', path: 'src/billing/invoice.ts', line: 3,
      signature: 'export function computeTotal(amount: number): number {', revision: revision(BEFORE['src/billing/invoice.ts']!),
    }]);
    expect(evidence(fromBrowser, browserPort.passes[0]!, 'computeTotal')).toEqual(evidence(fromIde, idePort.passes[0]!, 'computeTotal'));
  });

  it('after an incremental edit, the IDE and browser lookups carry identical symbol, path, revision and line evidence, equal to a clean build', async () => {
    const ide = await ideHost(BEFORE);
    const browser = browserHost(BEFORE);
    const idePort = observedRepoMapPort();
    const browserPort = observedRepoMapPort();
    await mapOf(ide.caps, idePort);
    await mapOf(browser.caps, browserPort);
    await ide.edit(EDIT);
    browser.edit(EDIT);

    const ideMap = await mapOf(ide.caps, idePort);
    const browserMap = await mapOf(browser.caps, browserPort);
    // Only the mapped files that changed are extracted again; the ignored paths never count.
    const changed = ['src/billing/invoice.ts', 'src/legacy/invoice.ts', 'src/shared/tax.ts'];
    expect([...idePort.passes[1]!.extracted].sort()).toEqual(changed);
    expect([...browserPort.passes[1]!.extracted].sort()).toEqual(changed);

    const cited = (map: SerializedRepoGraph, pass: ObservedPass) => ['computeTotal', 'vatRate', 'taxRate', 'renderReport'].map((name) => evidence(map, pass, name));
    expect(JSON.stringify(cited(browserMap, browserPort.passes[1]!))).toBe(JSON.stringify(cited(ideMap, idePort.passes[1]!)));
    expect(evidence(ideMap, idePort.passes[1]!, 'computeTotal')).toEqual([
      {
        symbol: 'computeTotal', path: 'src/billing/invoice.ts', line: 5,
        signature: 'export function computeTotal(amount: number, discount: number): number {', revision: revision(EDIT['src/billing/invoice.ts']!),
      },
      {
        symbol: 'computeTotal', path: 'src/legacy/invoice.ts', line: 2,
        signature: 'export function computeTotal(): number {', revision: revision(EDIT['src/legacy/invoice.ts']!),
      },
    ]);
    expect(evidence(ideMap, idePort.passes[1]!, 'vatRate')).toEqual([{
      symbol: 'vatRate', path: 'src/shared/tax.ts', line: 1, signature: 'export function vatRate(): number {', revision: revision(EDIT['src/shared/tax.ts']!),
    }]);
    expect(evidence(ideMap, idePort.passes[1]!, 'taxRate')).toEqual([]);
    expect(browserPort.passes[1]!.revisions.get('src/report.ts')).toBe(revision(BEFORE['src/report.ts']!));

    // Incremental = clean (a port with no held index builds fresh), on each host and across them.
    const ideClean = JSON.stringify(await mapOf(ide.caps, freshRepoMapPort));
    expect(JSON.stringify(ideMap)).toBe(ideClean);
    expect(JSON.stringify(browserMap)).toBe(ideClean);
    expect(JSON.stringify(await mapOf(browser.caps, freshRepoMapPort))).toBe(ideClean);
  });
});
