import { describe, expect, it } from 'vitest';
import { DEFAULT_TIMELINE_LABELS } from './labels';
import { executionGroupSummary, groupItems, groupToolNodes, toolGroupSummary, type ToolGroup } from './toolGroups';
import type { TimelineNode } from '../timelineModel';

const base = (ts: number) => ({ ts, order: 1 });
const thinking = (key: string, durationMs: number, ts = 1): TimelineNode => ({ key, kind: 'thinking', ...base(ts), durationMs, step: 0 });
const tool = (key: string, ts = 2, isError = false): TimelineNode => ({ key, kind: 'tool', ...base(ts), label: 'read_file', args: { path: 'a' }, result: 'ok', isError });
const retry = (key: string, ts = 3): TimelineNode => ({ key, kind: 'retry', ...base(ts), reason: 'malformed', attempt: 1, max: 2 });
const recall = (key: string, ts = 0): TimelineNode => ({ key, kind: 'recall', ...base(ts), version: 1, count: 2, items: [] });
const assistant: TimelineNode = { key: 'a', kind: 'assistant', ...base(9), message: { id: 1, role: 'assistant', content: 'Done', metadata: null, seq: 1, createdAt: '' }, text: 'Done' };

describe('groupToolNodes', () => {
  it('puts a turn\'s thinking, calls, retries and memory steps in ONE group, in the order they happened', () => {
    const rows = groupToolNodes([recall('r'), thinking('t', 1000), tool('c'), retry('x'), assistant]);
    expect(rows).toHaveLength(2);
    const group = rows[0] as ToolGroup;
    expect(group.kind).toBe('toolGroup');
    expect(groupItems(group).map((n) => n.key)).toEqual(['r', 't', 'c', 'x']);
    expect(group.tools.map((n) => n.key)).toEqual(['c']);
    expect(rows[1]).toBe(assistant);
  });

  it('starts a new group after the reply', () => {
    const rows = groupToolNodes([tool('a'), assistant, tool('b')]);
    expect(rows.map((r) => r.kind)).toEqual(['toolGroup', 'assistant', 'toolGroup']);
  });
});

describe('executionGroupSummary', () => {
  const group = (nodes: TimelineNode[]) => groupToolNodes(nodes)[0] as ToolGroup;

  it('names what the turn thought, used, remembered and retried', () => {
    expect(executionGroupSummary(group([recall('r'), thinking('t', 4000), tool('c'), retry('x')]), DEFAULT_TIMELINE_LABELS))
      .toBe('Thought for 4s · Used read_file (1) · Memory (1) · 1 retried');
  });

  it('is never empty: thinking alone, memory alone', () => {
    expect(executionGroupSummary(group([thinking('t', 2000)]), DEFAULT_TIMELINE_LABELS)).toBe('Thought for 2s');
    expect(executionGroupSummary(group([recall('r')]), DEFAULT_TIMELINE_LABELS)).toBe('Memory (1)');
  });
});

describe('toolGroupSummary extras', () => {
  it('leaves a summary without extras unchanged', () => {
    expect(toolGroupSummary([], DEFAULT_TIMELINE_LABELS)).toBe('');
  });
});
