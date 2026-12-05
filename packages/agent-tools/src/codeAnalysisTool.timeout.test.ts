/**
 * The per-tool time limit of `analyze_codebase`: a tool that never ends is recorded `failed` ("timed out"), is not run again
 * for the same tree, and never holds the analysis. The run's own Stop is not a timeout.
 */

import { describe, expect, it, vi } from 'vitest';
import type { CodeAnalysisSnapshot } from './codeAnalysis.js';
import { ANALYZERS, createAnalyzeCodebaseTool } from './codeAnalysisTool.js';
import { okResult } from './delta/adapters/analyzer.js';
import type { L3Verdict } from './delta/adapters/l3Cache.js';

function binding() {
  const kept = new Map<string, L3Verdict>();
  return {
    kept,
    l3: {
      cache: {
        get: async () => undefined,
        put: async () => undefined,
        verdicts: { get: async (key: string) => kept.get(key), put: async (key: string, v: L3Verdict) => { kept.set(key, v); } },
      },
      keyOf: async (tool: string) => `key:${tool}`,
      ignored: async () => [] as string[],
      toResult: (tool: 'import-graph' | 'jscpd' | 'knip', version: string) => okResult(tool, version, []),
    },
  };
}

const isAnalyzer = (command: string): boolean => command.startsWith('npm exec');

/** A shell whose analyzers end only when their signal aborts; it then resolves (as the editor's shell does) or throws. */
const hanging = (onAbort: 'resolve' | 'throw', signal?: AbortSignal) => ({
  caps: {
    shell: {
      run: (command: string, opts?: { signal?: AbortSignal }) => isAnalyzer(command)
        ? new Promise((resolve, reject) => {
          const end = () => (onAbort === 'resolve' ? resolve({ ok: false, aborted: true, stdout: '' }) : reject(new Error('aborted')));
          if (opts?.signal?.aborted) end();
          else opts?.signal?.addEventListener('abort', end, { once: true });
        })
        : Promise.resolve({ ok: true, exitCode: 0, stdout: '' }),
    },
    repoRead: { readFile: async () => ({ ok: true, content: '' }) },
  },
  ...(signal ? { signal } : {}),
}) as never;

const toolsOf = (result: { data: Record<string, unknown> }) => (result.data.snapshot as CodeAnalysisSnapshot).tools;

describe('analyze_codebase: per-tool time limit', () => {
  it.each(['resolve', 'throw'] as const)('regression: a hung tool is failed as timed out and remembered (shell would %s)', async (onAbort) => {
    const b = binding();
    const onToolSettled = vi.fn();
    const onToolStarted = vi.fn();
    const result = await createAnalyzeCodebaseTool({ l3: b.l3, analyzerTimeoutMs: 20, onToolStarted, onToolSettled }).execute({}, hanging(onAbort));
    const tools = toolsOf(result);
    expect(tools).toHaveLength(3);
    // The import graph has no npm form, so a host that bundles nothing never launches it: not measured, not timed out.
    const launched = tools.filter((t) => t.name !== 'import-graph');
    expect(tools.find((t) => t.name === 'import-graph')).toMatchObject({ status: 'not_measured' });
    for (const tool of launched) expect(tool).toMatchObject({ status: 'failed', error: expect.stringContaining('timed out') });
    expect(onToolStarted.mock.calls.map(([name]) => name)).toEqual(ANALYZERS.map((a) => a.name));
    expect(onToolSettled.mock.calls.map(([tool]) => tool)).toEqual(tools);
    expect(b.kept.size).toBe(launched.length);
  });

  it('the run\'s Stop is not a timeout: nothing is remembered', async () => {
    const b = binding();
    const stop = new AbortController();
    setTimeout(() => stop.abort(), 10);
    const result = await createAnalyzeCodebaseTool({ l3: b.l3, analyzerTimeoutMs: 60_000 }).execute({}, hanging('throw', stop.signal));
    for (const tool of toolsOf(result)) expect(tool.error ?? '').not.toContain('timed out');
    expect(b.kept.size).toBe(0);
  });
});
