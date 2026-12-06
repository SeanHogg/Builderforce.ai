/**
 * analyze_codebase launches its three analyzers through THE launcher (`delta/adapters/bundledTool.ts` `runBundled`), the
 * same one the run delta uses, over a shell-backed exec (`shellAnalyzerExec.ts`). These tests pin the status each way a launch
 * can end, and the launcher's own options (the npm exec fallback, the silent bundled tool) that only `analyze_codebase` passes.
 */

import { afterEach, describe, expect, it } from 'vitest';
import type { CodeAnalysisSnapshot } from './codeAnalysis.js';
import { createAnalyzeCodebaseTool, setBundledAnalyzers } from './codeAnalysisTool.js';
import { okResult, type AnalyzerSide, type LauncherExec } from './delta/adapters/analyzer.js';
import { runBundled } from './delta/adapters/bundledTool.js';
import type { L3CacheEntry, L3Verdict } from './delta/adapters/l3Cache.js';
import { shellAnalyzerExec } from './shellAnalyzerExec.js';

const ENTRIES = { 'import-graph': '/ext/dc/bin/dc.mjs', jscpd: '/ext/jscpd/bin/jscpd', knip: '/ext/knip/bin/knip.js' };
const dependency = { modules: [{ source: 'src/a.ts', dependencies: [] }] };
const unresolved = { modules: [{ source: 'src/a.ts', dependencies: [{ couldNotResolve: true }, { couldNotResolve: true }, { resolved: 'src/b.ts' }] }] };
const duplicates = { duplicates: [] };
const unused = { files: [], issues: [] };

afterEach(() => setBundledAnalyzers(undefined));

interface Call { command: string; cwd?: string | undefined }

/** A shell answering each bundled entry (or npm exec form) with its report; `behave` can override a command. */
function host(opts: { dc?: unknown; report?: string; behave?: (command: string) => unknown } = {}) {
  const calls: Call[] = [];
  const reads: string[] = [];
  const caps = {
    shell: {
      run: async (command: string, o?: { cwd?: string }) => {
        calls.push({ command, cwd: o?.cwd });
        const custom = opts.behave?.(command);
        if (custom !== undefined) return custom;
        const stdout = /\/dc\/|depcruise/.test(command) ? JSON.stringify(opts.dc ?? dependency) : /\/knip\/|--call="?knip|--call=knip/.test(command) ? JSON.stringify(unused) : '';
        return { ok: true, exitCode: 0, stdout };
      },
    },
    repoRead: { readFile: async (path: string) => { reads.push(path); return { ok: true, content: opts.report ?? JSON.stringify(duplicates) }; } },
  };
  return { calls, reads, ctx: { caps } as never };
}

function binding(seed: Record<string, L3CacheEntry> = {}) {
  const store = new Map(Object.entries(seed));
  const puts: string[] = [];
  const kept = new Map<string, L3Verdict>();
  return {
    puts, store, kept,
    l3: {
      cache: {
        get: async (key: string) => store.get(key),
        put: async (key: string, entry: L3CacheEntry) => { puts.push(key); store.set(key, entry); },
        verdicts: { get: async (key: string) => kept.get(key), put: async (key: string, v: L3Verdict) => { kept.set(key, v); } },
      },
      keyOf: async (tool: string) => `key:${tool}`,
      ignored: async () => [] as string[],
      toResult: (tool: 'import-graph' | 'jscpd' | 'knip', version: string) => okResult(tool, version, []),
    },
  };
}

const toolsOf = (result: { data: Record<string, unknown> }) => (result.data.snapshot as CodeAnalysisSnapshot).tools;

describe('analyze_codebase through the one launcher', () => {
  it('regression: a bundled host with a missing entry is not_measured / analyzer-unavailable, never zero findings, and nothing is launched for it', async () => {
    setBundledAnalyzers({ 'import-graph': ENTRIES['import-graph'] });
    const h = host();
    const tools = toolsOf(await createAnalyzeCodebaseTool().execute({}, h.ctx));
    expect(tools.find((t) => t.name === 'jscpd')).toMatchObject({ status: 'not_measured', reason: 'analyzer-unavailable' });
    expect(tools.find((t) => t.name === 'knip')).toMatchObject({ status: 'not_measured', reason: 'analyzer-unavailable' });
    expect(h.calls.some((c) => /jscpd|knip|npm/.test(c.command))).toBe(false);
  });

  it('regression: a bundled analyzer that prints nothing is not_measured', async () => {
    setBundledAnalyzers(ENTRIES);
    const h = host({ report: '', behave: (command) => (command.startsWith('node "') ? { ok: true, exitCode: 0, stdout: '' } : undefined) });
    const tools = toolsOf(await createAnalyzeCodebaseTool().execute({}, h.ctx));
    expect(tools.every((t) => t.status === 'not_measured' && t.reason === 'analyzer-unavailable')).toBe(true);
  });

  it('regression: a bundled analyzer whose setup throws before launch is not_measured, not failed', async () => {
    setBundledAnalyzers(ENTRIES);
    const h = host({ behave: (command) => { if (command.startsWith('node -e')) throw new Error('spawn node ENOENT'); return undefined; } });
    const tools = toolsOf(await createAnalyzeCodebaseTool().execute({}, h.ctx));
    expect(tools.map((t) => t.status)).toEqual(['not_measured', 'not_measured', 'not_measured']);
  });

  it('regression: a non-bundled host failure is `failed` with the message capped at 1000 chars, and the tree\'s own failure is remembered', async () => {
    const b = binding();
    const h = host({ behave: (command) => { if (command.includes('--call=knip') || command.includes('knip')) throw new Error('x'.repeat(2000)); return undefined; } });
    const tools = toolsOf(await createAnalyzeCodebaseTool({ l3: b.l3 }).execute({}, h.ctx));
    const knip = tools.find((t) => t.name === 'knip') as { status: string; error: string };
    expect(knip.status).toBe('failed');
    expect(knip.error).toHaveLength(1000);
    expect(knip.error.startsWith('Error: xxx')).toBe(true);
    expect(b.kept.get('key:knip')).toEqual({ status: 'failed', error: knip.error });
  });

  it('regression: unresolved local imports of the import graph are `failed` with the count, and that result is never stored in L3', async () => {
    setBundledAnalyzers(ENTRIES);
    const b = binding();
    const h = host({ dc: unresolved });
    const result = await createAnalyzeCodebaseTool({ l3: b.l3 }).execute({}, h.ctx);
    expect(toolsOf(result).find((t) => t.name === 'import-graph')).toMatchObject({ status: 'failed', error: '2 imports could not be resolved; graph coverage is incomplete.' });
    expect(b.puts).not.toContain('key:import-graph');
    expect(b.puts.sort()).toEqual(['key:jscpd', 'key:knip']);
    // The graph it did measure still reaches the snapshot.
    expect((result.data.snapshot as CodeAnalysisSnapshot).nodes).toContain('src/a.ts');
  });

  it('regression: knip runs with the scope as its cwd; the others take it as an argument at the root', async () => {
    setBundledAnalyzers(ENTRIES);
    const h = host();
    await createAnalyzeCodebaseTool().execute({ path: 'packages/app' }, h.ctx);
    const knip = h.calls.filter((c) => c.command.includes('/knip/'));
    expect(knip).toHaveLength(1);
    expect(knip[0]!.cwd).toBe('packages/app');
    expect(h.calls.filter((c) => c.command.startsWith('node "') && !c.command.includes('/knip/')).every((c) => c.cwd === undefined)).toBe(true);
    expect(h.calls.some((c) => c.command.includes('/jscpd/') && c.command.endsWith(' packages/app'))).toBe(true);
  });

  it('regression: jscpd reads its report file from a scan-unique output directory (a second scan uses another)', async () => {
    setBundledAnalyzers(ENTRIES);
    const dirs: string[] = [];
    for (let i = 0; i < 2; i++) {
      const h = host();
      await createAnalyzeCodebaseTool().execute({}, h.ctx);
      const command = h.calls.find((c) => c.command.includes('/jscpd/'))!.command;
      const dir = /--output=(\S+)/.exec(command)![1]!;
      expect(dir).toMatch(/^\.builderforce\/code-analysis\/[0-9a-f-]{36}$/);
      expect(h.reads).toEqual([`${dir}/jscpd-report.json`]);
      dirs.push(dir);
    }
    expect(dirs[0]).not.toBe(dirs[1]);
  });

  it('regression: an L3 hit short-circuits the launch (nothing is run for that tool)', async () => {
    setBundledAnalyzers(ENTRIES);
    const b = binding({ 'key:knip': { result: okResult('knip', '5.30.0', []), raw: unused } });
    const h = host();
    const tools = toolsOf(await createAnalyzeCodebaseTool({ l3: b.l3 }).execute({}, h.ctx));
    expect(tools.find((t) => t.name === 'knip')).toMatchObject({ status: 'complete' });
    expect(h.calls.some((c) => c.command.includes('/knip/'))).toBe(false);
  });

  it('a host that bundles nothing launches the pinned npm exec form, with the call quoted as one word (the in-house import graph has none: not_measured)', async () => {
    const h = host();
    const tools = toolsOf(await createAnalyzeCodebaseTool().execute({}, h.ctx));
    expect(tools.map((t) => [t.name, t.status])).toEqual([['import-graph', 'not_measured'], ['jscpd', 'complete'], ['knip', 'complete']]);
    expect(h.calls.some((c) => /import-graph|dependency-cruiser|typescript@/.test(c.command))).toBe(false);
    const knip = h.calls.find((c) => c.command.includes('--call=knip'))!.command;
    expect(knip).toBe('npm exec --yes --package=knip@6.52.0 "--call=knip --reporter=json --no-progress"');
  });
});

describe('runBundled options only analyze_codebase passes', () => {
  const side = (over: Partial<AnalyzerSide> = {}): AnalyzerSide => ({ side: 'after', dir: '.', changed: [], entries: {}, bundled: false, ...over });
  const exec = (stdout: string, seen: string[][] = []): LauncherExec => ({
    run: async (argv) => { seen.push([...argv]); return { started: true, exitCode: 0, stdout, stderr: '' }; },
    readText: async () => undefined,
    writeText: async () => undefined,
    tempDir: async () => ({ path: 'scratch', dispose: async () => undefined }),
  });

  it('never falls back to npm exec unless asked (the run delta never asks)', async () => {
    const seen: string[][] = [];
    const r = await runBundled('knip', side(), exec('{"files":[],"issues":[]}', seen), undefined);
    expect(r).toMatchObject({ status: 'skipped', reason: 'tool-absent' });
    expect(seen).toEqual([]);
  });

  it('npm exec is used only on a host that bundles nothing: a bundled host with no entry stays skipped', async () => {
    const seen: string[][] = [];
    expect(await runBundled('knip', side({ bundled: true }), exec('{}', seen), undefined, { npmExec: true })).toMatchObject({ status: 'skipped', reason: 'analyzer-unavailable' });
    expect(seen).toEqual([]);
    const ran = await runBundled('knip', side(), exec('{"files":[],"issues":[]}', seen), undefined, { npmExec: true });
    expect(ran).toMatchObject({ version: '6.52.0' });
    expect(seen[0]!.slice(0, 3)).toEqual(['npm', 'exec', '--yes']);
  });

  it('a bundled tool that prints nothing is `failed` for the run delta and `skipped` when silentIsUnavailable', async () => {
    const bundled = side({ bundled: true, entries: { knip: '/ext/knip.js' } });
    expect(await runBundled('knip', bundled, exec(''), undefined)).toMatchObject({ status: 'failed', reason: 'exit-failed' });
    expect(await runBundled('knip', bundled, exec(''), undefined, { silentIsUnavailable: true })).toMatchObject({ status: 'skipped', reason: 'analyzer-unavailable' });
  });

  it('a report the tool\'s validator rejects is failed / invalid-report', async () => {
    const bundled = side({ bundled: true, entries: { knip: '/ext/knip.js' } });
    expect(await runBundled('knip', bundled, exec('{"files":[]}'), undefined, { validate: (r) => Array.isArray(r.issues) })).toMatchObject({ status: 'failed', reason: 'invalid-report' });
  });

  it('a launch that throws is classified, never thrown: skipped before launch on a bundled host, failed with the message otherwise', async () => {
    const bundledSide = side({ bundled: true, entries: { knip: '/ext/knip.js' } });
    const throwing: LauncherExec = { ...exec(''), run: async () => { throw new Error('boom'); } };
    expect(await runBundled('knip', bundledSide, throwing, undefined)).toMatchObject({ status: 'skipped', reason: 'analyzer-unavailable' });
    // Once the tool HAS run, a later failure (reading its report) is a failure.
    const unreadable: LauncherExec = { ...exec(''), readText: async () => { throw new Error('read boom'); } };
    expect(await runBundled('knip', bundledSide, unreadable, undefined, { reportFile: 'r.json' })).toMatchObject({ status: 'failed', reason: 'Error: read boom' });
    const failing: LauncherExec = { ...exec(''), tempDir: async () => { throw new Error('no scratch'); } };
    expect(await runBundled('knip', side({ bundled: true, entries: { knip: '/ext/knip.js' } }), failing, undefined)).toMatchObject({ status: 'skipped', reason: 'analyzer-unavailable' });
    expect(await runBundled('knip', side(), failing, undefined, { npmExec: true })).toMatchObject({ status: 'failed', reason: 'Error: no scratch' });
  });
});

describe('shellAnalyzerExec', () => {
  const ctxOf = (commands: string[]) => ({ caps: { shell: { run: async (c: string) => { commands.push(c); return { ok: true, exitCode: 0, stdout: 'out' }; } } } }) as never;

  it('turns argv into one command line: a bundled entry keeps its quoted path, a spaced argument is one word', async () => {
    const commands: string[] = [];
    const exec = shellAnalyzerExec(ctxOf(commands));
    await exec.run(['node', '/e/x.mjs', '--a=1', '--call=knip --b'], { cwd: '.', timeoutMs: 1 });
    expect(commands).toEqual(['node "/e/x.mjs" --a=1 "--call=knip --b"']);
  });

  it('writes a file through base64 so generated JSON crosses the shell untouched', async () => {
    const commands: string[] = [];
    await shellAnalyzerExec(ctxOf(commands)).writeText('.builderforce/code-analysis/s/dependencies.json', '{"a":"$x \\"q\\""}');
    expect(commands[0]).toContain("mkdirSync('.builderforce/code-analysis/s'");
    const b64 = /Buffer\.from\('([A-Za-z0-9+/=]+)','base64'\)/.exec(commands[0]!)![1]!;
    expect(Buffer.from(b64, 'base64').toString('utf8')).toBe('{"a":"$x \\"q\\""}');
  });

  it('a scratch directory is unique per call and a failed mkdir throws instead of being ignored', async () => {
    const exec = shellAnalyzerExec(ctxOf([]));
    expect((await exec.tempDir()).path).not.toBe((await exec.tempDir()).path);
    const broken = shellAnalyzerExec({ caps: { shell: { run: async () => ({ ok: false, stdout: '' }) } } } as never);
    await expect(broken.tempDir()).rejects.toThrow('Could not create');
  });

  it('a truncated report is read as no report', async () => {
    const exec = shellAnalyzerExec({ caps: { repoRead: { readFile: async () => ({ ok: true, content: '{"du', truncated: true }) } } } as never);
    expect(await exec.readText('r.json')).toBeUndefined();
  });
});
