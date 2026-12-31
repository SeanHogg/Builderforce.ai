import { beforeEach, describe, expect, it, vi } from 'vitest';
import { act, renderHook } from '@testing-library/react';

const rateAction = vi.fn();
const windowSources = { sentinel: 'windows' };
const pickFallbackModel = () => 'fallback';
const seen: Array<Record<string, unknown>> = [];
// What the mocked conversation also returns (the rating notice).
let conversationExtras: Record<string, unknown> = {};

vi.mock('@/lib/builderforceApi', () => ({ llmApi: { rateAction: (...args: unknown[]) => rateAction(...args) } }));
vi.mock('@/lib/reportError', () => ({ recordedFailure: (_what: string, fallback: unknown) => () => fallback }));
vi.mock('@/lib/brain/hooks/useBrainFailoverWiring', () => ({
  useBrainFailoverWiring: () => ({ llmModels: { fundingSurface: {} }, failoverPolicy: { sentinel: 'policy' }, pickFallbackModel, windowSources }),
}));
// Forced by the failover control the hook now builds (it words the control through the `brain` catalog).
vi.mock('next-intl', () => ({ useTranslations: () => (key: string) => `t:${key}` }));
vi.mock('@/lib/brain/failoverSurface', () => ({ diagnosticsModelSurface: () => ({ sentinel: 'surface' }) }));
vi.mock('@seanhogg/builderforce-brain-embedded', async (importOriginal) => ({
  ...(await importOriginal<Record<string, unknown>>()),
  useBrainConversation: (options: Record<string, unknown>) => { seen.push(options); return { messages: options.hostTranscript, ...conversationExtras }; },
}));

import { useCanvasBrainConversation } from './useCanvasBrainConversation';
import { canvasRowMetadata } from '../canvasConversationMessages';

const timeline = [
  { clientMessageId: 'u1', messageRole: 'user' as const, body: 'hi', createdAt: 't' },
  { clientMessageId: 'r1', messageRole: 'assistant' as const, body: 'done', createdAt: 't', metadata: { model: 'm-1' } },
];
const setFailover = vi.fn();
const notify = vi.fn();
const deps = { sessionId: 's1', timeline, modelSelection: { mode: 'auto' } as never, failover: { autoSelectOnFailover: false, failoverModels: [] }, setFailover, notify, evermindProjectId: null };

describe('useCanvasBrainConversation', () => {
  beforeEach(() => { seen.length = 0; conversationExtras = {}; notify.mockReset(); rateAction.mockReset().mockResolvedValue({ ok: true, rating: 1 }); });

  it('regression: a rating that could not be saved goes to the board toast and is cleared - it is never the run error', () => {
    const clearRatingNotice = vi.fn();
    conversationExtras = { ratingNotice: 'Could not save your rating: 500', clearRatingNotice };
    const { result } = renderHook(() => useCanvasBrainConversation(deps));
    expect(notify).toHaveBeenCalledWith('Could not save your rating: 500');
    expect(clearRatingNotice).toHaveBeenCalledTimes(1);
    expect((result.current.conversation as { error?: unknown }).error).toBeUndefined();
  });

  it('hands the shared conversation the localized rating-failure wording', () => {
    renderHook(() => useCanvasBrainConversation(deps));
    expect((seen[0]!.ratingFailureLabel as (reason: string) => string)('boom')).toBe('t:ratingSaveFailed');
  });

  it('regression: returns the failover control the Agents tab mounts (PRD 51 D3), bound to the preference and its saver', () => {
    const { result } = renderHook(() => useCanvasBrainConversation(deps));
    expect(result.current.failoverControl.settings).toBe(deps.failover);
    expect(result.current.failoverControl.onChange).toBe(setFailover);
    expect(result.current.failoverControl.labels?.autoSelect).toBe('t:failoverAutoSelect');
  });

  it('hands the shared conversation the canvas run key, the transcript and the canvas rating persistence, and returns the shared failover wiring', () => {
    const { result } = renderHook(() => useCanvasBrainConversation(deps));
    expect(seen[0]).toMatchObject({ entryPoint: 'canvas', chatId: 'canvas:s1' });
    expect(seen[0]!.hostRatingPersistence).toBeDefined();
    expect(result.current.windowSources).toBe(windowSources);
    expect(result.current.pickFallbackModel).toBe(pickFallbackModel);
  });

  it('regression: a thumb is filed by the row\'s clientMessageId and re-lit through the transcript, not by a timeline position', async () => {
    const { result } = renderHook(() => useCanvasBrainConversation(deps));
    const persistence = seen[0]!.hostRatingPersistence as { setMessageFeedback: (id: number, feedback: 'up' | null) => Promise<unknown> };
    await act(async () => { await persistence.setMessageFeedback(2, 'up'); });
    expect(rateAction).toHaveBeenCalledWith(expect.objectContaining({ subjectRef: 'canvas:s1:r1', resolvedModel: 'm-1', rating: 1 }));
    const rows = result.current.conversation.messages as Array<{ metadata: string | null }>;
    expect(canvasRowMetadata(rows[1])?.feedback).toBe('up');
    // Clearing the thumb removes it from the transcript again.
    const latest = seen[seen.length - 1]!.hostRatingPersistence as typeof persistence;
    await act(async () => { await latest.setMessageFeedback(2, null); });
    expect(canvasRowMetadata((result.current.conversation.messages as typeof rows)[1])?.feedback).toBeUndefined();
  });
});
