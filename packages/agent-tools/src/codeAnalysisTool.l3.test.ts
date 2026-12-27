/**
 * THE L3 result cache shared by the indexer's analysis and the run delta (PRD 41 §B7): with a binding, a tool whose
 * result is stored for this tree is not run (its raw report rebuilds the snapshot), a fresh result is stored as the run
 * delta's result shape plus its raw report, and the tools exclude the git-ignored folders exactly as the delta's adapters do.
 */

import { afterEach, describe, expect, it } from 'vitest';
import type { CodeAnalysisSnapshot } from './codeAnalysis.js';
import { createAnalyzeCodebaseTool, setBundledAnalyzers } from './codeAnalysisTool.js';
import { jscpdFindings, knipFindings, importGraphFindings } from './delta/adapters/index.js';
import { okResult } from './delta/adapters/analyzer.js';
import type { L3CacheEntry } from './delta/adapters/l3Cache.js';

const ENTRIES = { 'import-graph': '/ext/dc/bin/dc.mjs', jscpd: '/ext/jscpd/bin/jscpd', knip: '/ext/knip/bin/knip.js' };
const dependency = { modules: [{ source: 'src/a.ts', dependencies: [{ resolved: 'src/b.ts', circular: true, cycle: ['src/a.ts', 'src/b.ts'] }] }, { source: 'src/b.ts', dependencies: [] }] };
const duplicates = { duplicates: [{ fragment: 'x = 1;', firstFile: { name: 'src/a.ts', start: 1 }, secondFile: { name: 'src/b.ts', start: 1 } }] };
const unused = { files: ['src/dead.ts'], issues: [] };

afterEach(() => setBundledAnalyzers(undefined));

function binding(seed: Record<string, L3CacheEntry> = {}) {
  const store = new Map(Object.entries(seed));
  const puts: string[] = [];
  return {
    puts, store,
    l3: {
      cache: { get: async (key: string) => store.get(key), put: async (key: string, entry: L3CacheEntry) => { puts.push(key); store.set(key, entry); } },
      keyOf: async (tool: string) => `key:${tool}`,
      ignored: async () => ['dist'],
      toResult: (tool: 'import-graph' | 'jscpd' | 'knip', version: string, raw: unknown) => okResult(tool, version,
        tool === 'jscpd' ? jscpdFindings(raw, '.', 'after') : tool === 'knip' ? knipFindings(raw, 'after') : importGraphFindings(raw, '.', 'after')),
    },
  };
}

const run = (commands: string[]) => async (command: string) => {
  commands.push(command);
  return { ok: true, exitCode: 0, stdout: command.includes('/dc/') ? JSON.stringify(dependency) : command.includes('/knip/') ? JSON.stringify(unused) : '' };
};
const caps = (commands: string[]) => ({ caps: { shell: { run: run(commands) }, repoRead: { readFile: async () => ({ ok: true, content: JSON.stringify(duplicates) }) } } }) as never;

describe('analyze_codebase with THE L3 cache', () => {
  it('stores each fresh result in the run delta\'s shape with its raw report, and excludes the ignored folders', async () => {
    setBundledAnalyzers(ENTRIES);
    const b = binding();
    const commands: string[] = [];
    const result = await createAnalyzeCodebaseTool({ l3: b.l3 }).execute({}, caps(commands));
    expect((result.data.snapshot as CodeAnalysisSnapshot).tools.map((t) => t.status)).toEqual(['complete', 'complete', 'complete']);
    expect(b.puts.sort()).toEqual(['key:import-graph', 'key:jscpd', 'key:knip']);
    const jscpd = b.store.get('key:jscpd')!;
    expect(jscpd.raw).toEqual(duplicates);
    expect(jscpd.result).toMatchObject({ tool: 'jscpd', status: 'ok' });
    expect(jscpd.result.findings.map((f) => f.kind)).toEqual(['clone-group']);
    expect(b.store.get('key:knip')!.result.findings.map((f) => f.kind)).toEqual(['unused-file']);
    expect(commands.find((c) => c.includes('/jscpd/'))).toContain('dist/**');
  });

  it('a stored result (the run delta\'s, or an earlier pass\'s) is not run again: its raw report rebuilds the snapshot', async () => {
    setBundledAnalyzers(ENTRIES);
    const b = binding({ 'key:knip': { result: okResult('knip', '5.30.0', knipFindings(unused, 'after')), raw: unused } });
    const commands: string[] = [];
    const result = await createAnalyzeCodebaseTool({ l3: b.l3 }).execute({}, caps(commands));
    expect(commands.some((c) => c.includes('/knip/'))).toBe(false);
    const snapshot = result.data.snapshot as CodeAnalysisSnapshot;
    expect(snapshot.issues.some((i) => i.kind === 'unused-file' && i.locations[0]!.path === 'src/dead.ts')).toBe(true);
    expect(snapshot.tools.find((t) => t.name === 'knip')).toMatchObject({ status: 'complete' });
  });

  it('a stored result with no raw report (a writer that had none) is run again', async () => {
    setBundledAnalyzers(ENTRIES);
    const b = binding({ 'key:knip': { result: okResult('knip', '5.30.0', []) } });
    const commands: string[] = [];
    await createAnalyzeCodebaseTool({ l3: b.l3 }).execute({}, caps(commands));
    expect(commands.some((c) => c.includes('/knip/'))).toBe(true);
  });
});

it('regression: the local analyzer launcher gets the workspace and deadline and returns full JSON reports', async () => {
  setBundledAnalyzers(ENTRIES);
  const dirs: string[] = [];
  const signals: boolean[] = [];
  const tool = createAnalyzeCodebaseTool({ launcher: { dir: '/work with spaces', exec: {
    async run(argv, opts) {
      dirs.push(opts.cwd);
      signals.push(!!opts.signal);
      return { started: true, exitCode: 0, stderr: '', stdout: JSON.stringify(argv.join(' ').includes('/dc/') ? dependency : unused) };
    },
    tempDir: async () => ({ path: '/scratch', dispose: async () => undefined }),
    readText: async () => JSON.stringify(duplicates),
    writeText: async () => undefined,
  } } });
  const result = await tool.execute({}, caps([]));
  expect(dirs).toEqual(Array(3).fill('/work with spaces'));
  expect(signals).toEqual([true, true, true]);
  expect((result.data.snapshot as CodeAnalysisSnapshot).tools.map(t => t.status)).toEqual(['complete', 'complete', 'complete']);
});

it('regression: a workspace containing repositories without its own manifest does not run Knip against the parent', async () => {
  setBundledAnalyzers(ENTRIES);
  const entries: string[] = [];
  const tool = createAnalyzeCodebaseTool({ launcher: { dir: '/parent', exec: {
    async run(argv) {
      entries.push(argv[1]!);
      return { started: true, exitCode: 0, stderr: '', stdout: JSON.stringify(dependency) };
    },
    tempDir: async () => ({ path: '/scratch', dispose: async () => undefined }),
    readText: async path => path.endsWith('/package.json') ? undefined : JSON.stringify(duplicates),
    writeText: async () => undefined,
  } } });
  const result = await tool.execute({}, caps([]));
  expect(entries).not.toContain(ENTRIES.knip);
  expect((result.data.snapshot as CodeAnalysisSnapshot).tools.find(t => t.name === 'knip')?.status).toBe('not_measured');
});
