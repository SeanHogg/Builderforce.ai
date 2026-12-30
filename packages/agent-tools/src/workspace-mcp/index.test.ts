import os from 'node:os';
import { describe, expect, it, vi } from 'vitest';
import { resolveName } from '@seanhogg/builderforce-mcp';
import { withInProcessMcp } from '@seanhogg/builderforce-mcp/server';
import {
  WORKSPACE_MCP_INFO,
  createWorkspaceMcpServer,
  createWorkspaceMcpTools,
  resolveWorkspaceMcpTool,
  resolveWorkspaceSemantic,
  type WorkspaceMcpTool,
} from './index.js';

const ROOT = os.tmpdir();

/** A fake workspace: the ports a handler reaches are stubs; nothing touches the disk until a tool actually reads. */
function fakeResolve() {
  const caps = {
    capabilities: new Set<string>(),
    repoRead: {
      listFiles: vi.fn(async () => []),
      readFile: vi.fn(async () => ({ ok: false })),
      searchCode: vi.fn(async () => []),
    },
  };
  const resolve = vi.fn(async (root?: string) => ({ root: root ?? ROOT, caps: caps as never }));
  return { resolve, caps };
}

const BASE_NAMES = [
  'list_files', 'search', 'read_file', 'symbol', 'outline', 'find', 'map', 'read_compressed', 'local_research', 'dossier', 'output_filter',
  'analyze_run_delta', 'scan', 'analyze_cpu_profile', 'measure_code_size', 'evaluate_improvement',
  'run_checks', 'graph', 'architecture', 'duplicates', 'run_guards', 'code_shield', 'evidence_gate', 'review_gate',
  'completion_guard', 'run_diagnostic', 'git_status', 'git_diff', 'analyze_run_efficiency', 'references', 'git_history', 'compress', 'run_all', 'catalog',
];
const advertised = (names: string[]) => names.map((n) => `workspace__${n}`);
const names = (tools: readonly WorkspaceMcpTool[]) => tools.map((t) => t.name);

describe('createWorkspaceMcpTools: the tool list', () => {
  const { resolve } = fakeResolve();
  const base = createWorkspaceMcpTools(resolve);

  it('advertises the default set, in order, with no opt-in tools', () => {
    expect(names(base)).toEqual(advertised(BASE_NAMES));
  });

  it('names are unique', () => {
    const all = createWorkspaceMcpTools(resolve, { analyzeCodebase: true, sessionDelta: async () => ({}) });
    expect(new Set(names(all)).size).toBe(all.length);
  });

  it('every tool has a name, a description, an object input schema, an effect and the workspace surface', () => {
    const all = createWorkspaceMcpTools(resolve, { analyzeCodebase: true, sessionDelta: async () => ({}) });
    for (const tool of all) {
      expect(tool.name, tool.name).toMatch(/^workspace__[A-Za-z0-9_-]+$/);
      expect(tool.name.length).toBeLessThanOrEqual(64);
      expect(typeof tool.description).toBe('string');
      expect(tool.description.trim().length, tool.name).toBeGreaterThan(0);
      expect(tool.inputSchema.type).toBe('object');
      expect(['read', 'write', 'external']).toContain(tool.effect);
      expect(tool.surfaces).toEqual(['workspace']);
      expect(typeof tool.run).toBe('function');
    }
  });

  it('every name round-trips through the shared naming codec as a workspace tool', () => {
    for (const tool of base) {
      const resolved = resolveName(tool.name);
      expect(resolved?.source).toBe('workspace');
      expect(`workspace__${resolved!.tool}`).toBe(tool.name);
    }
  });

  it('every tool accepts an optional projectRoot string', () => {
    for (const tool of base) {
      expect(tool.inputSchema.properties?.projectRoot, tool.name).toEqual({ type: 'string', description: 'Absolute path to the workspace root' });
      expect(tool.inputSchema.required ?? [], tool.name).not.toContain('projectRoot');
    }
  });

  it('the default tools are all reads', () => {
    for (const tool of base) expect(tool.effect, tool.name).toBe('read');
  });

  it('compression tools probe availability', () => {
    expect(base.filter((t) => t.available).map((t) => t.name)).toEqual(['workspace__read_compressed', 'workspace__compress']);
  });

  it('`references` requires texts', () => {
    expect(base.find((t) => t.name === 'workspace__references')!.inputSchema.required).toEqual(['texts']);
  });

  it('`find` is always registered (it is not option-gated)', () => {
    expect(names(base)).toContain('workspace__find');
  });
});

describe('createWorkspaceMcpTools: option-gated tools', () => {
  const { resolve } = fakeResolve();

  it('`analyze` appears only with analyzeCodebase, as an approved write', () => {
    expect(names(createWorkspaceMcpTools(resolve))).not.toContain('workspace__analyze');
    expect(names(createWorkspaceMcpTools(resolve, {}))).not.toContain('workspace__analyze');
    const tools = createWorkspaceMcpTools(resolve, { analyzeCodebase: true });
    const analyze = tools.find((t) => t.name === 'workspace__analyze')!;
    expect(analyze).toBeDefined();
    expect(analyze.effect).toBe('write');
    expect(analyze.approveWrite?.({})).toBe(true);
    expect(names(tools)).toHaveLength(BASE_NAMES.length + 1);
  });

  it('`session_delta` appears only with a sessionDelta host, as a read', () => {
    expect(names(createWorkspaceMcpTools(resolve))).not.toContain('workspace__session_delta');
    const tools = createWorkspaceMcpTools(resolve, { sessionDelta: async () => ({}) });
    const delta = tools.find((t) => t.name === 'workspace__session_delta')!;
    expect(delta).toBeDefined();
    expect(delta.effect).toBe('read');
    expect(delta.inputSchema.properties).toHaveProperty('base');
    expect(delta.inputSchema.properties).toHaveProperty('paths');
    expect(delta.inputSchema.properties).toHaveProperty('analyzers');
    expect(delta.inputSchema.properties).toHaveProperty('projectRoot');
  });

  it('both options together add both tools and nothing else', () => {
    const tools = createWorkspaceMcpTools(resolve, { analyzeCodebase: true, sessionDelta: async () => ({}) });
    expect(new Set(names(tools))).toEqual(new Set(advertised([...BASE_NAMES, 'analyze', 'session_delta'])));
  });

  it('requireRoot makes projectRoot required first on every tool, keeping existing requireds', () => {
    const tools = createWorkspaceMcpTools(resolve, { requireRoot: true, analyzeCodebase: true, sessionDelta: async () => ({}) });
    for (const tool of tools) expect(tool.inputSchema.required?.[0], tool.name).toBe('projectRoot');
    expect(tools.find((t) => t.name === 'workspace__references')!.inputSchema.required).toEqual(['projectRoot', 'texts']);
  });

  it('requireRoot does not alter the tool names or count', () => {
    expect(names(createWorkspaceMcpTools(resolve, { requireRoot: true }))).toEqual(advertised(BASE_NAMES));
  });
});

describe('workspace tool handlers', () => {
  const find = (tools: readonly WorkspaceMcpTool[], name: string) => tools.find((t) => t.name === `workspace__${name}`)!;

  it('reject a blank or non-string projectRoot before resolving a workspace', async () => {
    const { resolve } = fakeResolve();
    const tool = find(createWorkspaceMcpTools(resolve), 'references');
    for (const projectRoot of ['', '   ', 5, null, {}]) {
      await expect(tool.run({ projectRoot, texts: [] }), String(projectRoot)).rejects.toThrow('projectRoot must be an absolute workspace path');
    }
    expect(resolve).not.toHaveBeenCalled();
  });

  it('pass projectRoot to the workspace resolver', async () => {
    const { resolve } = fakeResolve();
    const tool = find(createWorkspaceMcpTools(resolve), 'references');
    await tool.run({ projectRoot: ROOT, texts: [] });
    expect(resolve).toHaveBeenCalledWith(ROOT);
  });

  it('resolve the default workspace when no projectRoot is given', async () => {
    const { resolve } = fakeResolve();
    await find(createWorkspaceMcpTools(resolve), 'references').run({ texts: [] });
    expect(resolve).toHaveBeenCalledWith(undefined);
  });

  it('fail clearly when the host has no read capability', async () => {
    const resolve = vi.fn(async () => ({ root: ROOT, caps: { capabilities: new Set() } as never }));
    await expect(find(createWorkspaceMcpTools(resolve), 'references').run({ texts: [] })).rejects.toThrow('Workspace read capability unavailable');
  });

  it('references: an empty list is an empty result', async () => {
    const { resolve } = fakeResolve();
    expect(await find(createWorkspaceMcpTools(resolve), 'references').run({ texts: [] })).toEqual({ results: [] });
  });

  it('references: reports one result per text, indexed', async () => {
    const { resolve } = fakeResolve();
    const out = await find(createWorkspaceMcpTools(resolve), 'references').run({ texts: ['plain prose', 'more prose'] }) as { results: Array<{ index: number }> };
    expect(out.results.map((r) => r.index)).toEqual([0, 1]);
  });

  it.each([
    ['not an array', 'x'],
    ['missing', undefined],
    ['over 50 entries', Array.from({ length: 51 }, () => 'a')],
    ['an entry that is not a string', ['a', 1]],
    ['an entry over 10000 chars', ['a'.repeat(10_001)]],
  ])('references: rejects texts that are %s', async (_label, texts) => {
    const { resolve } = fakeResolve();
    await expect(find(createWorkspaceMcpTools(resolve), 'references').run({ texts })).rejects.toThrow(/texts must contain up to 50 strings/);
  });

  it('compress: validates text, kind and rate before touching the compressor', async () => {
    const { resolve } = fakeResolve();
    const compress = find(createWorkspaceMcpTools(resolve), 'compress');
    await expect(compress.run({ text: 5 })).rejects.toThrow('text must be a string of at most 100000 characters');
    await expect(compress.run({ text: 'a'.repeat(100_001) })).rejects.toThrow('text must be a string of at most 100000 characters');
    await expect(compress.run({ text: 'x', kind: 'html' })).rejects.toThrow('kind must be markdown, text, log, or code');
    for (const rate of [0, -1, 1.5, NaN, '0.5']) {
      await expect(compress.run({ text: 'x', rate }), String(rate)).rejects.toThrow('rate must be greater than 0 and at most 1');
    }
  });

  it('session_delta: forwards validated args and the resolved root to the host and returns its answer', async () => {
    const { resolve } = fakeResolve();
    const host = vi.fn(async () => ({ findings: [] }));
    const tool = find(createWorkspaceMcpTools(resolve, { sessionDelta: host }), 'session_delta');
    expect(await tool.run({ projectRoot: ROOT, base: 'main', paths: ['a.ts'] })).toEqual({ findings: [] });
    expect(host).toHaveBeenCalledWith(ROOT, { base: 'main', paths: ['a.ts'] });
  });

  it('session_delta: an unsafe base never reaches the host', async () => {
    const { resolve } = fakeResolve();
    const host = vi.fn(async () => ({}));
    const tool = find(createWorkspaceMcpTools(resolve, { sessionDelta: host }), 'session_delta');
    await expect(tool.run({ base: '--output=x' })).rejects.toThrow(/base must be a git ref/);
    expect(host).not.toHaveBeenCalled();
  });

  it('analyze: answers a clear error (not a crash) when the workspace lacks a required capability', async () => {
    const { resolve } = fakeResolve();
    const tool = find(createWorkspaceMcpTools(resolve, { analyzeCodebase: true }), 'analyze');
    const out = await tool.run({}) as { ok: boolean; error: string };
    expect(out.ok).toBe(false);
    expect(out.error).toMatch(/^analyze is not available in this workspace \(missing capability: /);
  });
});

describe('resolveWorkspaceMcpTool', () => {
  const tool = (name: string, legacyName?: string): WorkspaceMcpTool => ({
    name, ...(legacyName ? { legacyName } : {}), description: 'd', inputSchema: { type: 'object' }, effect: 'read', surfaces: [], run: async () => null,
  });

  it('prefers the advertised name', () => {
    const a = tool('workspace__a');
    expect(resolveWorkspaceMcpTool([a], [tool('workspace__a')], 'workspace__a')).toBe(a);
  });

  it('falls back to a compatibility tool by legacy name or by name', () => {
    const legacy = tool('workspace__b', 'workspace_b_old');
    const other = tool('legacy_only');
    expect(resolveWorkspaceMcpTool([], [legacy, other], 'workspace_b_old')).toBe(legacy);
    expect(resolveWorkspaceMcpTool([], [legacy, other], 'legacy_only')).toBe(other);
  });

  it('is null for an unknown name', () => {
    expect(resolveWorkspaceMcpTool([tool('workspace__a')], [tool('workspace__b', 'x')], 'nope')).toBeNull();
  });
});

describe('resolveWorkspaceSemantic', () => {
  const desktopCap = { search: vi.fn(), repoMap: vi.fn() } as never;
  const localCap = { search: vi.fn(), repoMap: vi.fn() } as never;

  it('uses Desktop when it answers and never builds the local index', async () => {
    const local = vi.fn(() => localCap);
    const out = await resolveWorkspaceSemantic({ desktop: async () => desktopCap, local, onDesktopError: vi.fn() });
    expect(out).toBe(desktopCap);
    expect(local).not.toHaveBeenCalled();
  });

  it('falls back to the local index when Desktop has nothing', async () => {
    const out = await resolveWorkspaceSemantic({ desktop: async () => undefined, local: () => localCap, onDesktopError: vi.fn() });
    expect(out).toBe(localCap);
  });

  it('reports a throwing Desktop probe (never swallows it) and falls back', async () => {
    const error = new Error('probe failed');
    const onDesktopError = vi.fn();
    const out = await resolveWorkspaceSemantic({ desktop: async () => { throw error; }, local: () => localCap, onDesktopError });
    expect(out).toBe(localCap);
    expect(onDesktopError).toHaveBeenCalledTimes(1);
    expect(onDesktopError).toHaveBeenCalledWith(error);
  });
});

describe('createWorkspaceMcpServer (in-process)', () => {
  const tool = (over: Partial<WorkspaceMcpTool> = {}): WorkspaceMcpTool => ({
    name: 'workspace__t', description: 'd', inputSchema: { type: 'object' }, effect: 'read', surfaces: ['workspace'],
    run: async () => ({ answer: 42 }), ...over,
  });

  it('identifies itself', () => {
    expect(WORKSPACE_MCP_INFO).toEqual({ name: 'builderforce-workspace', version: '1.0.0' });
  });

  it('lists available tools and hides one whose probe says no', async () => {
    const server = createWorkspaceMcpServer([
      tool({ name: 'workspace__a' }),
      tool({ name: 'workspace__b', available: async () => false }),
      tool({ name: 'workspace__c', available: async () => true }),
    ]);
    const listed = await withInProcessMcp(server, (client) => client.listTools());
    expect(listed.tools.map((t) => t.name)).toEqual(['workspace__a', 'workspace__c']);
  });

  it('runs a read tool and returns its result', async () => {
    const run = vi.fn(async () => ({ answer: 42 }));
    const server = createWorkspaceMcpServer([tool({ run })]);
    const result = await withInProcessMcp(server, (client) => client.callTool({ name: 'workspace__t', arguments: { q: 1 } }));
    expect(result.isError).not.toBe(true);
    expect(JSON.stringify(result)).toContain('42');
    expect(run).toHaveBeenCalledWith({ q: 1 });
  });

  it('refuses a write tool that has no approveWrite, without running it', async () => {
    const run = vi.fn(async () => ({}));
    const server = createWorkspaceMcpServer([tool({ effect: 'write', run })]);
    const result = await withInProcessMcp(server, (client) => client.callTool({ name: 'workspace__t', arguments: {} }));
    expect(result.isError).toBe(true);
    expect(run).not.toHaveBeenCalled();
  });

  it('runs a write tool its own approveWrite approves, and refuses one it declines', async () => {
    const run = vi.fn(async () => ({ done: true }));
    const approved = createWorkspaceMcpServer([tool({ effect: 'write', approveWrite: () => true, run })]);
    const ok = await withInProcessMcp(approved, (client) => client.callTool({ name: 'workspace__t', arguments: {} }));
    expect(ok.isError).not.toBe(true);
    expect(run).toHaveBeenCalledTimes(1);

    const declined = createWorkspaceMcpServer([tool({ effect: 'write', approveWrite: () => false, run })]);
    const no = await withInProcessMcp(declined, (client) => client.callTool({ name: 'workspace__t', arguments: {} }));
    expect(no.isError).toBe(true);
    expect(run).toHaveBeenCalledTimes(1);
  });

  it('maps a handler failure to an error result carrying its message', async () => {
    const server = createWorkspaceMcpServer([tool({ run: async () => { throw new Error('disk on fire'); } })]);
    const result = await withInProcessMcp(server, (client) => client.callTool({ name: 'workspace__t', arguments: {} }));
    expect(result.isError).toBe(true);
    expect(JSON.stringify(result)).toContain('disk on fire');
  });

  it('serves a compatibility tool by its legacy name', async () => {
    const compat = tool({ name: 'workspace__old', legacyName: 'workspace_old_alias', run: async () => ({ via: 'compat' }) });
    const server = createWorkspaceMcpServer([tool()], [compat]);
    const result = await withInProcessMcp(server, (client) => client.callTool({ name: 'workspace_old_alias', arguments: {} }));
    expect(JSON.stringify(result)).toContain('compat');
  });

  it('rejects an unknown tool', async () => {
    const server = createWorkspaceMcpServer([tool()]);
    await expect(withInProcessMcp(server, (client) => client.callTool({ name: 'workspace__missing', arguments: {} }))).rejects.toThrow(/Unknown tool/);
  });
});

it('compares supplied snapshots through the read-only MCP tool without reading the workspace', async () => {
  const { resolve, caps } = fakeResolve();
  const tool = createWorkspaceMcpTools(resolve).find(t => t.name === 'workspace__analyze_run_delta')!;
  expect(tool.effect).toBe('read');
  const files = [{ path: 'src/a.ts', before: null, after: "const a = fs.readFileSync('x');" }];
  expect(await tool.run({ files })).toMatchObject({ ok: false });
  caps.capabilities.add('source.compare');
  expect(await tool.run({ files })).toMatchObject({ ok: true, scope: 'static', delta: { digest: expect.any(String) } });
  expect(await tool.run({ files: [] })).toMatchObject({ ok: false, status: 'invalid' });
  expect(caps.repoRead.readFile).not.toHaveBeenCalled();
}, 60_000);

it('lists and runs both analysis tools over the MCP protocol', async () => {
  const { mkdtemp, writeFile, unlink, rmdir } = await import('node:fs/promises');
  const { join } = await import('node:path');
  const root = await mkdtemp(join(os.tmpdir(), 'workspace-scan-'));
  const path = 'sample.ts';
  const after = "const value = fs.readFileSync('a');";
  await writeFile(join(root, path), after);
  try {
    const server = createWorkspaceMcpServer(createWorkspaceMcpTools(() => ({
      root, caps: {
        capabilities: new Set(['repo.read', 'source.compare']),
        repoRead: { listFiles: async () => ({ ok: true, paths: [path] }), readFile: vi.fn(), searchCode: vi.fn() },
      },
    })));
    await withInProcessMcp(server, async client => {
      const listed = await client.listTools();
      expect(listed.tools.map(t => t.name)).toEqual(expect.arrayContaining(['workspace__scan', 'workspace__analyze_run_delta']));
      const scan = await client.callTool({ name: 'workspace__scan', arguments: { paths: [path], rules: ['sync-io'] } });
      expect(scan.structuredContent).toMatchObject({ ok: true, findings: [{ file: path, ruleId: 'sync-io' }] });
      const delta = await client.callTool({ name: 'workspace__analyze_run_delta', arguments: { files: [{ path, before: null, after }] } });
      expect(delta.structuredContent).toMatchObject({ ok: true, scope: 'static' });
    });
  } finally {
    await unlink(join(root, path));
    await rmdir(root);
  }
}, 60_000);
