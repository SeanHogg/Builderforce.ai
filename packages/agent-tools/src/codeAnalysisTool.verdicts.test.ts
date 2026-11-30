/**
 * What the analysis records about each tool beyond its status: the wall time it took (`ms`, additive and optional), and a failure
 * that is the TREE's own, remembered beside the L3 results so the next analysis of the same tree does not run the tool to fail the
 * same way (`knowledge/analysisRetention.ts`). A failure that is the moment's (a timeout) is never remembered.
 */

import { afterEach, describe, expect, it } from 'vitest';
import type { CodeAnalysisSnapshot } from './codeAnalysis.js';
import { createAnalyzeCodebaseTool, setBundledAnalyzers, type TimedToolEntry } from './codeAnalysisTool.js';
import { okResult } from './delta/adapters/analyzer.js';
import type { L3CacheEntry, L3Verdict } from './delta/adapters/l3Cache.js';

const dependency = { modules: [{ source: 'src/a.ts', dependencies: [] }] };
const duplicates = { duplicates: [] };

afterEach(() => setBundledAnalyzers(undefined));

function binding(verdicts: Record<string, L3Verdict> = {}) {
  const store = new Map<string, L3CacheEntry>();
  const kept = new Map(Object.entries(verdicts));
  return {
    kept,
    l3: {
      cache: {
        get: async (key: string) => store.get(key),
        put: async (key: string, entry: L3CacheEntry) => { store.set(key, entry); },
        verdicts: { get: async (key: string) => kept.get(key), put: async (key: string, v: L3Verdict) => { kept.set(key, v); } },
      },
      keyOf: async (tool: string) => `key:${tool}`,
      ignored: async () => [] as string[],
      toResult: (tool: 'dependency-cruiser' | 'jscpd' | 'knip', version: string) => okResult(tool, version, []),
    },
  };
}

/** A shell where knip answers `knip` (a string, or a thrown error) and the others succeed. */
const caps = (commands: string[], knip: string | Error) => ({
  caps: {
    shell: {
      run: async (command: string) => {
        commands.push(command);
        if (command.includes('knip')) {
          if (knip instanceof Error) throw knip;
          return { ok: true, exitCode: 0, stdout: knip };
        }
        return { ok: true, exitCode: 0, stdout: command.includes('dependency-cruiser') ? JSON.stringify(dependency) : '' };
      },
    },
    repoRead: { readFile: async () => ({ ok: true, content: JSON.stringify(duplicates) }) },
  },
}) as never;

const toolsOf = (result: { data: Record<string, unknown> }) => (result.data.snapshot as CodeAnalysisSnapshot).tools as TimedToolEntry[];

describe('analyze_codebase: per-tool durations', () => {
  // regression: a review that spent minutes in `analyse` could not say which tool took them.
  it('regression: tool entries carry their run time', async () => {
    const result = await createAnalyzeCodebaseTool().execute({}, caps([], JSON.stringify({ files: [], issues: [] })));
    const tools = toolsOf(result);
    expect(tools).toHaveLength(3);
    for (const tool of tools) {
      expect(typeof tool.ms).toBe('number');
      expect(tool.ms).toBeGreaterThanOrEqual(0);
    }
  });

  it('a tool served from the L3 cache is timed too', async () => {
    const b = binding();
    await b.l3.cache.put('key:knip', { result: okResult('knip', '1', []), raw: { files: [], issues: [] } });
    const result = await createAnalyzeCodebaseTool({ l3: b.l3 }).execute({}, caps([], 'unused'));
    expect(toolsOf(result).find((t) => t.name === 'knip')).toMatchObject({ status: 'complete' });
    expect(typeof toolsOf(result).find((t) => t.name === 'knip')!.ms).toBe('number');
  });
});

describe('analyze_codebase: failures that are the tree\'s own', () => {
  it('remembers a deterministic failure with the tree, and does not run the tool again for it', async () => {
    const b = binding();
    const first: string[] = [];
    const one = await createAnalyzeCodebaseTool({ l3: b.l3 }).execute({}, caps(first, 'not json at all'));
    expect(toolsOf(one).find((t) => t.name === 'knip')).toMatchObject({ status: 'failed' });
    expect(b.kept.get('key:knip')).toMatchObject({ status: 'failed' });

    const second: string[] = [];
    const two = await createAnalyzeCodebaseTool({ l3: b.l3 }).execute({}, caps(second, 'not json at all'));
    expect(second.some((c) => c.includes('knip'))).toBe(false);
    expect(toolsOf(two).find((t) => t.name === 'knip')).toMatchObject({ status: 'failed', error: b.kept.get('key:knip')!.error });
  });

  it('regression: a timed-out tool is not remembered, so the next analysis retries it', async () => {
    const b = binding();
    await createAnalyzeCodebaseTool({ l3: b.l3 }).execute({}, caps([], new Error('command timed out after 180000ms')));
    expect(b.kept.has('key:knip')).toBe(false);
    const again: string[] = [];
    await createAnalyzeCodebaseTool({ l3: b.l3 }).execute({}, caps(again, JSON.stringify({ files: [], issues: [] })));
    expect(again.some((c) => c.includes('knip'))).toBe(true);
  });

  it('a store without verdicts runs a failing tool every time (no memory, no error)', async () => {
    const b = binding();
    const { verdicts: _none, ...cache } = b.l3.cache;
    const commands: string[] = [];
    await createAnalyzeCodebaseTool({ l3: { ...b.l3, cache } }).execute({}, caps(commands, 'not json at all'));
    await createAnalyzeCodebaseTool({ l3: { ...b.l3, cache } }).execute({}, caps(commands, 'not json at all'));
    expect(commands.filter((c) => c.includes('knip'))).toHaveLength(2);
  });
});
