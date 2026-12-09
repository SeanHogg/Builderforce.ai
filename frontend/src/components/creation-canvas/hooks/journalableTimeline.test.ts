import { describe, expect, it } from 'vitest';
import type { CanvasTimelineMessage } from '../canvasBoardTypes';
import { journalableTimeline } from './journalableTimeline';

const row = (id: string, metadata?: CanvasTimelineMessage['metadata']): CanvasTimelineMessage => (
  { clientMessageId: id, messageRole: 'user', body: id, createdAt: '2026-12-08T00:00:00.000Z', ...(metadata ? { metadata } : {}) }
);

describe('journalableTimeline', () => {
  const command = row('/help', { composerCommand: { kind: 'input', jobId: 'j1' } });
  const reply = row('Commands', { composerCommand: { kind: 'reply', jobId: 'j1' } });
  const said = row('hello');

  it('regression: a viewer\'s `/` command rows stay local (the server refuses a viewer\'s transcript row, which would dead-letter)', () => {
    expect(journalableTimeline([command, reply, said], false)).toEqual([said]);
  });

  it('an editor keeps every row, command rows included', () => {
    const all = [command, reply, said];
    expect(journalableTimeline(all, true)).toBe(all);
  });
});
