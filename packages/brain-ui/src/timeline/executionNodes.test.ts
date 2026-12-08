import { describe, expect, it } from 'vitest';
import type { TimelineNode } from '../timelineModel';
import { isExecutionNode, withoutExecutionNodes } from './executionNodes';

const base = { ts: 1, order: 1 };
const nodes: TimelineNode[] = [
  { key: 'u', kind: 'user', ...base, message: { id: 1, role: 'user', content: 'x', metadata: null, seq: 1, createdAt: '' }, text: 'x', images: [] },
  { key: 'th', kind: 'thinking', ...base, step: 0 },
  { key: 'to', kind: 'tool', ...base, label: 't', args: {}, result: 'ok', isError: false },
  { key: 're', kind: 'retry', ...base, reason: 'truncated', attempt: 1, max: 2 },
  { key: 'rc', kind: 'recall', ...base, version: 1, count: 0, items: [] },
  { key: 'le', kind: 'learn', ...base, version: 1 },
  { key: 'rn', kind: 'reconcile', ...base, version: 1, count: 1 },
  { key: 'er', kind: 'error', ...base, label: 'agent.run', message: 'boom' },
  { key: 'st', kind: 'streaming', ...base, text: 'half' },
];

describe('execution nodes', () => {
  it('names the six execution kinds and nothing of the conversation itself', () => {
    expect(nodes.filter(isExecutionNode).map((n) => n.kind)).toEqual(['thinking', 'tool', 'retry', 'recall', 'learn', 'reconcile']);
  });

  it('withoutExecutionNodes keeps messages, errors and the streaming reply', () => {
    expect(withoutExecutionNodes(nodes).map((n) => n.key)).toEqual(['u', 'er', 'st']);
  });
});
