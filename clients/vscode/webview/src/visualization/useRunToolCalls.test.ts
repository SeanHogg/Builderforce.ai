import { describe, expect, it } from 'vitest';

import { buildChangeGraph } from './changeGraph';
import { parseUnifiedDiff } from './diffModel';
import { changeSet } from './diffFixtures.test-util';
import { isNewRunStart, nextRunToolCalls, type RunToolCall } from './useRunToolCalls';

const TS = '2026-01-01T00:00:00.000Z';

describe('nextRunToolCalls', () => {
  it('appends a successful mutating call that names a file', () => {
    const next = nextRunToolCalls([], { chatId: 1, name: 'write_file', mutating: true, ok: true, path: 'src/a.ts' }, TS);
    expect(next).toEqual([{ tool: 'write_file', path: 'src/a.ts', ts: TS }]);
  });

  it('ignores read-only calls, failed calls and calls with no path', () => {
    const prev: RunToolCall[] = [];
    expect(nextRunToolCalls(prev, { chatId: 1, name: 'read_file', mutating: false, ok: true, path: 'a' }, TS)).toBe(prev);
    expect(nextRunToolCalls(prev, { chatId: 1, name: 'write_file', mutating: true, ok: false, path: 'a' }, TS)).toBe(prev);
    expect(nextRunToolCalls(prev, { chatId: 1, name: 'run_command', mutating: true, ok: true }, TS)).toBe(prev);
    expect(nextRunToolCalls(prev, { chatId: 1, name: 'write_file', mutating: true, ok: true, path: '  ' }, TS)).toBe(prev);
  });
});

describe('isNewRunStart', () => {
  it('is true only on the idle to running edge', () => {
    expect(isNewRunStart(false, true)).toBe(true);
    expect(isNewRunStart(true, true)).toBe(false);
    expect(isNewRunStart(true, false)).toBe(false);
    expect(isNewRunStart(false, false)).toBe(false);
  });
});

describe('regression: Written by is no longer always empty', () => {
  it('a mutating tool call for a changed file yields a non-empty tools list on that file\'s node', () => {
    const calls = nextRunToolCalls([], { chatId: 1, name: 'edit_file', mutating: true, ok: true, path: 'src/a.ts' }, TS);
    const graph = buildChangeGraph(changeSet(['src/a.ts', 'modified', false]), parseUnifiedDiff(''), [...calls]);
    expect(graph.nodes[0]!.tools).toEqual(['edit_file']);
    expect(graph.nodes[0]!.firstTouchedAt).toBe(TS);
  });
});
