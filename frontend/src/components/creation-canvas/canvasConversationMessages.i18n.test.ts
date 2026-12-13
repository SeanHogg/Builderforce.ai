import { describe, expect, it } from 'vitest';
import { canvasTimelineAsBrainMessages } from './canvasConversationMessages';
import type { CanvasTimelineMessage } from './canvasBoardTypes';

const row = (over: Partial<CanvasTimelineMessage>): CanvasTimelineMessage => ({
  clientMessageId: 'c1', messageRole: 'assistant', body: 'hello', createdAt: '2026-12-13T00:00:00Z', ...over,
});

describe('canvasTimelineAsBrainMessages — platform-worded rows', () => {
  it('regression: an agent-authored row with metadata.i18n renders through t() in the viewer\'s language, not as its key', () => {
    const calls: Array<[string, unknown]> = [];
    const translate = (key: string, params?: Record<string, string | number>) => { calls.push([key, params]); return `T(${key})`; };
    const [message] = canvasTimelineAsBrainMessages([
      row({ body: 'creationCanvas.workforceChat.assigned', metadata: { i18n: { key: 'creationCanvas.workforceChat.assigned', params: { task: 'Draft' } }, authoredBy: { kind: 'agent', ref: 'manifest:writer', name: 'writer' } } }),
    ], {}, translate);
    expect(message?.content).toBe('T(creationCanvas.workforceChat.assigned)');
    expect(calls).toEqual([['creationCanvas.workforceChat.assigned', { task: 'Draft' }]]);
    expect(JSON.parse(message!.metadata as string).authoredBy.ref).toBe('manifest:writer');
  });

  it('keeps the agent\'s own text, and any row without a key, exactly as stored', () => {
    const translate = () => { throw new Error('must not translate'); };
    const rows = canvasTimelineAsBrainMessages([row({ body: 'Done: 3 drafts' }), row({ clientMessageId: 'c2', metadata: {} })], {}, translate);
    expect(rows.map((r) => r.content)).toEqual(['Done: 3 drafts', 'hello']);
  });

  it('without a translator the stored body (the key) is the fallback', () => {
    const [message] = canvasTimelineAsBrainMessages([row({ body: 'creationCanvas.workforceChat.failed', metadata: { i18n: { key: 'creationCanvas.workforceChat.failed' } } })]);
    expect(message?.content).toBe('creationCanvas.workforceChat.failed');
  });
});
