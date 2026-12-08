import { beforeEach, describe, expect, it, vi } from 'vitest';

const rateAction = vi.fn();
vi.mock('@/lib/builderforceApi', () => ({ llmApi: { rateAction: (...args: unknown[]) => rateAction(...args) } }));
const recorded = vi.fn();
vi.mock('@/lib/reportError', () => ({ recordedFailure: (_what: string, fallback: unknown) => (error: unknown) => { recorded(error); return fallback; } }));

import { canvasRatingPersistence } from './canvasRatingPersistence';
import { canvasTimelineAsBrainMessages } from './canvasConversationMessages';

const rows = [
  { clientMessageId: 'u1', messageRole: 'user' as const, body: 'hi', createdAt: 't' },
  { clientMessageId: 'r1', messageRole: 'assistant' as const, body: 'done', createdAt: 't', metadata: { model: 'm-1', tools: ['a', 'b'] } },
  { clientMessageId: 'r2', messageRole: 'assistant' as const, body: 'no model', createdAt: 't' },
];

describe('canvasRatingPersistence', () => {
  beforeEach(() => { recorded.mockReset(); rateAction.mockReset().mockResolvedValue({ ok: true, rating: 1 }); });

  it('files the press against the row\'s stable clientMessageId, its model and its last tool', async () => {
    const onFiled = vi.fn();
    const persistence = canvasRatingPersistence({ sessionId: 's1', evermindProjectId: 9, messages: () => canvasTimelineAsBrainMessages(rows), onFiled });
    await persistence.setMessageFeedback(2, 'up');
    expect(rateAction).toHaveBeenCalledWith({ surface: 'canvas', subjectKind: 'turn', subjectRef: 'canvas:s1:r1', resolvedModel: 'm-1', toolName: 'b', projectId: 9, rating: 1 });
    expect(onFiled).toHaveBeenCalledWith('r1', 'up');
  });

  it('regression: a transcript that grew above the row does not move the rating onto another row', async () => {
    let transcript = canvasTimelineAsBrainMessages(rows);
    const persistence = canvasRatingPersistence({ sessionId: 's1', evermindProjectId: null, messages: () => transcript, onFiled: vi.fn() });
    // The press names the id the row had when it rendered (2); the transcript is read at press time,
    // where an inserted row has pushed it to id 3 - the lookup follows the row's own message, not a timeline index.
    transcript = canvasTimelineAsBrainMessages([{ clientMessageId: 'ins', messageRole: 'system' as const, body: 'n', createdAt: 't' }, ...rows]);
    await persistence.setMessageFeedback(3, 'down');
    expect(rateAction).toHaveBeenCalledWith(expect.objectContaining({ subjectRef: 'canvas:s1:r1', rating: -1, projectId: null }));
  });

  it('clearing a thumb files rating 0; a reply with no model files nothing', async () => {
    const onFiled = vi.fn();
    const persistence = canvasRatingPersistence({ sessionId: 's1', evermindProjectId: null, messages: () => canvasTimelineAsBrainMessages(rows), onFiled });
    await persistence.setMessageFeedback(2, null);
    expect(rateAction).toHaveBeenCalledWith(expect.objectContaining({ rating: 0 }));
    rateAction.mockClear();
    await persistence.setMessageFeedback(3, 'up');
    expect(rateAction).not.toHaveBeenCalled();
    expect(onFiled).toHaveBeenCalledTimes(1);
  });

  // CHANGED (forced by finding 9): a failed filing used to resolve `{ ok: false }`, which hid it from the conversation's `onFailure`.
  it('regression: a failed filing is recorded AND rethrown, so the conversation reverts the thumb and reports it', async () => {
    const failure = new Error('offline');
    rateAction.mockRejectedValue(failure);
    const onFiled = vi.fn();
    const persistence = canvasRatingPersistence({ sessionId: 's1', evermindProjectId: null, messages: () => canvasTimelineAsBrainMessages(rows), onFiled });
    await expect(persistence.setMessageFeedback(2, 'up')).rejects.toBe(failure);
    expect(recorded).toHaveBeenCalledWith(failure);
    expect(onFiled).not.toHaveBeenCalled();
  });

  it('regression: a filing the server refuses ({ ok: false }) does not re-light the thumb in the transcript', async () => {
    rateAction.mockResolvedValue({ ok: false, rating: 0 });
    const onFiled = vi.fn();
    const persistence = canvasRatingPersistence({ sessionId: 's1', evermindProjectId: null, messages: () => canvasTimelineAsBrainMessages(rows), onFiled });
    await expect(persistence.setMessageFeedback(2, 'up')).resolves.toMatchObject({ ok: false });
    expect(onFiled).not.toHaveBeenCalled();
  });

  it('regression: a reply with no model returns { ok: false } (so the hook can revert its optimistic thumb)', async () => {
    const persistence = canvasRatingPersistence({ sessionId: 's1', evermindProjectId: null, messages: () => canvasTimelineAsBrainMessages(rows), onFiled: vi.fn() });
    await expect(persistence.setMessageFeedback(3, 'up')).resolves.toEqual({ ok: false });
  });
});
