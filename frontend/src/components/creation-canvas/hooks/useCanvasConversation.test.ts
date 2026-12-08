import { describe, expect, it } from 'vitest';
import { timelineAsBrainMessages } from './useCanvasConversation';

describe('timelineAsBrainMessages', () => {
  it('maps timeline rows to transcript messages in order', () => {
    const out = timelineAsBrainMessages([
      { clientMessageId: 'a', messageRole: 'user', body: 'hi', createdAt: '2026-01-01T00:00:00Z' },
      { clientMessageId: 'b', messageRole: 'assistant', body: 'hello', createdAt: '2026-01-01T00:00:01Z' },
    ]);
    expect(out.map((m) => [m.role, m.content, m.seq])).toEqual([['user', 'hi', 1], ['assistant', 'hello', 2]]);
  });

  it('regression: execution step rows stay out of the transcript (the trace owns them)', () => {
    const out = timelineAsBrainMessages([
      { clientMessageId: 'a', messageRole: 'user', body: 'hi', createdAt: 't' },
      { clientMessageId: 'b', messageRole: 'system', body: 'canvas_add', createdAt: 't', metadata: { step: { label: 'canvas_add' } } },
    ]);
    expect(out).toHaveLength(1);
  });
});
