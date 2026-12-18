import { describe, expect, it } from 'vitest';
import { extractFileFacts } from './extract.js';
import { RepoGraph, RepoGraphBuilder, type SerializedRepoGraph } from './repoGraph.js';
import { MAX_HELD_SCOPES, RepoMapIndexes, type RepoMapIndexOptions, type RepoMapPass } from './repoMapIndex.js';
import { searchRepoSymbols } from './search.js';

type Tree = Record<string, string>;

const TREE: Tree = {
  'src/billing/invoice.ts': "import { taxRate } from '../shared/tax';\n\nexport function computeTotal(amount: number): number {\n  return amount * (1 + taxRate());\n}\n",
  'src/shared/tax.ts': 'export function taxRate(): number {\n  return 0.2;\n}\n',
  'src/legacy/invoice.ts': '// kept for the old export\nexport function computeTotal(): number {\n  return 0;\n}\n',
  'src/report.ts': "import { computeTotal } from './billing/invoice';\n\nexport function renderReport(): string {\n  return String(computeTotal(10));\n}\n",
  'README.md': '# computeTotal\n',
};
const MAPPED = ['src/billing/invoice.ts', 'src/legacy/invoice.ts', 'src/report.ts', 'src/shared/tax.ts'];

/** Indexes whose extractions are recorded in `extracted` (cleared by the caller between passes). */
function observed(options: Omit<RepoMapIndexOptions, 'extract'> = {}) {
  const extracted: string[] = [];
  const indexes = new RepoMapIndexes({ ...options, extract: (path, content) => { extracted.push(path); return extractFileFacts(path, content); } });
  return { indexes, extracted };
}

/** Feed a whole tree through one pass, in the given order, and build. */
function read(pass: RepoMapPass, tree: Tree, order: 'forward' | 'reverse' = 'forward'): SerializedRepoGraph {
  const entries = Object.entries(tree);
  for (const [path, content] of order === 'forward' ? entries : entries.reverse()) pass.addFile(path, content);
  return pass.build();
}

function clean(tree: Tree): SerializedRepoGraph {
  const builder = new RepoGraphBuilder();
  for (const [path, content] of Object.entries(tree)) builder.addFile(path, content);
  return builder.build();
}

const json = (graph: SerializedRepoGraph): string => JSON.stringify(graph);

describe('RepoMapIndexes', () => {
  it('builds exactly what a clean RepoGraphBuilder build does, whatever the order files arrive in', () => {
    const forward = read(new RepoMapIndexes().pass('')!, TREE, 'forward');
    const reverse = read(new RepoMapIndexes().pass('')!, TREE, 'reverse');
    expect(json(forward)).toBe(json(clean(TREE)));
    expect(json(reverse)).toBe(json(forward));
  });

  it('keeps every definer of a duplicate name, with its line', () => {
    const graph = RepoGraph.fromJSON(read(new RepoMapIndexes().pass('')!, TREE));
    expect(graph.symbols.filter((s) => s.name === 'computeTotal').map((s) => `${s.path}:${s.line}`)).toEqual(['src/billing/invoice.ts:3', 'src/legacy/invoice.ts:2']);
  });

  it('a second pass re-extracts only the changed files, drops the ones it did not see, and equals a clean build', () => {
    const { indexes, extracted } = observed();
    read(indexes.pass('')!, TREE);
    expect([...extracted].sort()).toEqual(MAPPED);
    extracted.length = 0;
    const edited: Tree = { ...TREE, 'src/shared/tax.ts': 'export function vatRate(): number {\n  return 0.2;\n}\n' };
    delete edited['src/legacy/invoice.ts'];
    const built = read(indexes.pass('')!, edited);
    expect(extracted).toEqual(['src/shared/tax.ts']);
    expect(json(built)).toBe(json(clean(edited)));
  });

  it('regression: a line-ending-only change re-extracts: LF pass then CRLF pass equals a clean build of the CRLF tree', () => {
    const { indexes, extracted } = observed();
    read(indexes.pass('')!, TREE);
    extracted.length = 0;
    const crlf: Tree = Object.fromEntries(Object.entries(TREE).map(([p, t]) => [p, t.replace(/\n/g, '\r\n')]));
    const built = read(indexes.pass('')!, crlf);
    expect([...extracted].sort()).toEqual(MAPPED);
    expect(json(built)).toBe(json(clean(crlf)));
  });

  it('keys every host path spelling by the one repo-path rule', () => {
    const pass = new RepoMapIndexes().pass('')!;
    pass.addFile('.\\src\\shared\\tax.ts', TREE['src/shared/tax.ts']!);
    expect(json(pass.build())).toBe(json(clean({ 'src/shared/tax.ts': TREE['src/shared/tax.ts']! })));
  });

  it("refuses a second open pass of the same scope until the first ends, and a stale end() never closes another pass", () => {
    const indexes = new RepoMapIndexes();
    const first = indexes.pass('')!;
    expect(indexes.pass('')).toBeNull();
    expect(indexes.pass('other')).not.toBeNull();
    first.end();
    const second = indexes.pass('')!;
    first.end();
    expect(indexes.pass('')).toBeNull();
    second.end();
    expect(indexes.pass('')).not.toBeNull();
  });

  it(`holds at most ${MAX_HELD_SCOPES} scopes: the least recently read is evicted, and its next read is a full, correct build`, () => {
    const { indexes, extracted } = observed();
    for (let i = 0; i <= MAX_HELD_SCOPES; i++) read(indexes.pass(`pkg${i}`)!, TREE);
    extracted.length = 0;
    read(indexes.pass('pkg1')!, TREE);
    expect(extracted).toEqual([]);
    const rebuilt = read(indexes.pass('pkg0')!, TREE);
    expect([...extracted].sort()).toEqual(MAPPED);
    expect(json(rebuilt)).toBe(json(clean(TREE)));
  });

  it('holds at most the held-source budget: over it, the least recently read scope is evicted', () => {
    const treeBytes = Object.entries(TREE).filter(([p]) => p.endsWith('.ts')).reduce((n, [, t]) => n + t.length, 0);
    const { indexes, extracted } = observed({ maxHeldBytes: treeBytes * 2 });
    for (const scope of ['a', 'b', 'c']) read(indexes.pass(scope)!, TREE);
    expect(indexes.statsForTest()).toMatchObject({ scopes: 2, heldBytes: treeBytes * 2 });
    extracted.length = 0;
    read(indexes.pass('c')!, TREE);
    expect(extracted).toEqual([]);
    const rebuilt = read(indexes.pass('a')!, TREE);
    expect([...extracted].sort()).toEqual(MAPPED);
    expect(json(rebuilt)).toBe(json(clean(TREE)));
  });

  it('keeps the identifier table bounded when one file is edited again and again with fresh names', () => {
    const indexes = new RepoMapIndexes();
    read(indexes.pass('')!, TREE);
    const base = indexes.statsForTest().identifiers;
    let last: SerializedRepoGraph | undefined;
    let tree: Tree = TREE;
    for (let i = 0; i < 50; i++) {
      tree = { ...TREE, 'src/shared/tax.ts': `export function rate${i}(): number {\n  const value${i}Alpha = 1;\n  const value${i}Beta = 2;\n  return value${i}Alpha + value${i}Beta;\n}\n` };
      last = read(indexes.pass('')!, tree);
    }
    expect(indexes.statsForTest().identifiers).toBeLessThanOrEqual(2 * base + 10);
    expect(json(last!)).toBe(json(clean(tree)));
  });
});

describe('regression: the repo map orders and keys paths the same in every host', () => {
  it('regression: RepoGraphBuilder keys a Windows or ./-prefixed path exactly as its POSIX spelling', () => {
    const spelled = new RepoGraphBuilder();
    spelled.addFile('src\\shared\\tax.ts', TREE['src/shared/tax.ts']!);
    spelled.addFile('./src/billing/invoice.ts', TREE['src/billing/invoice.ts']!);
    const posix = new RepoGraphBuilder();
    posix.addFile('src/shared/tax.ts', TREE['src/shared/tax.ts']!);
    posix.addFile('src/billing/invoice.ts', TREE['src/billing/invoice.ts']!);
    expect(spelled.build()).toEqual(posix.build());
  });

  it('regression: searchRepoSymbols breaks a score tie by code-unit path order, not the host locale', () => {
    const b = new RepoGraphBuilder();
    b.addFile('a.ts', 'export function widget() {\n  return 1;\n}\n');
    b.addFile('B.ts', 'export function widget() {\n  return 1;\n}\n');
    const hits = searchRepoSymbols(RepoGraph.fromJSON(b.build()), 'widget', { limit: 5 });
    // `localeCompare` puts a.ts first under ICU collation; code-unit order puts 'B' (0x42) before 'a' (0x61).
    expect(hits.map((h) => h.path)).toEqual(['B.ts', 'a.ts']);
  });

  it('regression: searchRepoSymbols reads a scope with surrounding blanks, a leading slash or ./ as the same folder', () => {
    const b = new RepoGraphBuilder();
    b.addFile('src/auth/session.ts', 'export function resolveMembership() {\n  return 4;\n}\n');
    b.addFile('src/authz/policy.ts', 'export function resolveMembershipPolicy() {\n  return 5;\n}\n');
    const repo = RepoGraph.fromJSON(b.build());
    for (const scope of [' src/auth ', '/src/auth/', './src/auth', 'src\\auth']) {
      expect(searchRepoSymbols(repo, 'membership', { limit: 5, scope }).map((h) => h.path)).toEqual(['src/auth/session.ts']);
    }
  });
});
