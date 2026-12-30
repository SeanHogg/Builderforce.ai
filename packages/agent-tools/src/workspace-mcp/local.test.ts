import { expect, it } from 'vitest';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { execFileSync } from 'node:child_process';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createMcpStdioClient } from '@seanhogg/builderforce-mcp/stdio';

it('executes the standalone catalog over stdio and refuses workspace switching', async () => {
  const root = await mkdtemp(join(tmpdir(), 'agent-tools-stdio-'));
  const script = fileURLToPath(new URL('../../../../scripts/agent-tools-mcp.mjs', import.meta.url));
  const client = createMcpStdioClient({ command: process.execPath, args: [script, '--root', root] },
    { info: { name: 'smoke', version: '1' }, timeoutMs: 60_000 });
  try {
    const path = 'example.ts';
    const query = 'exampleSymbol';
    const content = 'export function exampleSymbol() { return 42; }';
    await writeFile(join(root, path), content);
    await writeFile(join(root, 'run.cpuprofile'), JSON.stringify({
      nodes: [{ id: 1, callFrame: { functionName: query, url: path, lineNumber: 1 }, children: [] }], samples: [1],
    }));
    const git = (...args: string[]) => execFileSync('git', args, { cwd: root, windowsHide: true });
    git('init', '-q');
    git('add', path);
    git('-c', 'user.name=Fixture', '-c', 'user.email=test@example.invalid', 'commit', '-qm', 'fixture');
    const tools = await client.listTools();
    const names = tools.map(t => t.name);
    expect(names).toContain('workspace__run_all');
    expect(names).not.toContain('workspace__git_push');
    for (const tool of tools) expect(tool.outputSchema?.type).toBe('object');
    const call = async (name: string, args = {}) => {
      const result = await client.callTool('workspace__' + name, args);
      expect(result.isError, name).not.toBe(true);
      return result.structuredContent as Record<string, unknown>;
    };
    const catalog = await call('catalog');
    expect(catalog.unavailable).toContainEqual(expect.objectContaining({ name: 'workspace__local_research' }));
    const detector = await call('code_shield');
    const data = {
      search: { query }, read_file: { path }, symbol: { query }, outline: { path }, find: { query },
      output_filter: { text: 'ok\nwarning', grep: 'warning' },
      analyze_run_delta: { files: [{ path, before: null, after: content }] },
      analyze_cpu_profile: { profile: 'run.cpuprofile' },
      evaluate_improvement: { metrics: [{ name: 'ms', before: 2, after: 1 }], remaining: 1 },
      run_checks: { paths: [path] }, graph: { path },
      run_guards: { calls: [{ tool: 'list_files', args: {}, data: { ok: true } }] },
      code_shield: { path, content, rules: [(detector.rules as string[])[0]] },
      evidence_gate: { files: [{ absPath: path, isNew: true, deleted: false, hash: 'fixture' }] },
      review_gate: { authors: ['author'], diffHash: 'fixture' }, completion_guard: { text: content },
      run_diagnostic: { id: 'dora-quickcheck', input: {} },
      analyze_run_efficiency: { trace: { spans: [{ stage: 'start', ms: 2, startedAt: 0, step: 0 }] } },
      references: { texts: [query] },
    };
    const inputs = Object.fromEntries(Object.entries(data).map(([name, args]) => ['workspace__' + name, args]));
    const report = await call('run_all', { inputs });
    const results = report.results as { tool: string; status: string }[];
    expect(results.filter(row => row.status === 'failed')).toEqual([]);
    expect(results.filter(row => row.status === 'ran').map(row => row.tool).sort()).toEqual(
      names.filter(name => !['workspace__catalog', 'workspace__run_all', 'workspace__compress', 'workspace__read_compressed'].includes(name)).sort());
    expect((await client.callTool('workspace__read_file', { projectRoot: resolve(root, '..'), path })).isError).toBe(true);
    expect((await client.callTool('workspace__git_diff', { path: '../outside' })).isError).toBe(true);
  } finally {
    await client.close();
    await rm(root, { recursive: true, force: true });
  }
}, 90_000);
