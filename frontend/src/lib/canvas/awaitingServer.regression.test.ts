/**
 * The first Send on a brand-new session records its outcome before the server has the session: it was answered "Session not found"
 * and the outcome was lost.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest';

const apiRequest = vi.hoisted(() => vi.fn());
vi.mock('@/lib/apiClient', async (importOriginal) => ({ ...(await importOriginal<typeof import('@/lib/apiClient')>()), apiRequest }));

import { isSessionHeld, noteSessionHeld, whenSessionHeld } from '@/lib/activeCanvasSyncStatus';
import { creationSessionsApi } from '@/lib/builderforceApi';
import { takesNoAssignments } from './awaitingServer';

const outcome = (phase: 'started' | 'succeeded') => ({ correlationId: 'm1', action: 'prompt.evaluate', phase } as const);

beforeEach(() => apiRequest.mockReset().mockResolvedValue({ recorded: true, duplicate: false }));

describe('a write that waits for the server to hold the session', () => {
  it('regression: the outcomes of the first Send are kept, and sent in their order once the session is held', async () => {
    noteSessionHeld('new', false);
    const started = creationSessionsApi.recordOutcome('new', outcome('started'));
    const succeeded = creationSessionsApi.recordOutcome('new', outcome('succeeded'));
    // Said again meanwhile (another render): what waits is not dropped.
    noteSessionHeld('new', false);
    await Promise.resolve();
    expect(apiRequest).not.toHaveBeenCalled();

    noteSessionHeld('new', true);
    await expect(Promise.all([started, succeeded])).resolves.toHaveLength(2);
    const sent = apiRequest.mock.calls.map((args) => JSON.stringify(args));
    expect(sent).toHaveLength(2);
    expect(sent[0]).toContain('started');
    expect(sent[1]).toContain('succeeded');
    noteSessionHeld('new', true);
    expect(apiRequest).toHaveBeenCalledTimes(2);
  });

  it('is sent at once for a session that is held, or that nobody spoke of, and one session does not hold up another', async () => {
    noteSessionHeld('waiting', false);
    await creationSessionsApi.recordOutcome('another', outcome('started'));
    expect(apiRequest).toHaveBeenCalledTimes(1);
    expect(isSessionHeld('another')).toBe(true);
    expect(isSessionHeld('waiting')).toBe(false);
  });

  it('fails as its own request does', async () => {
    noteSessionHeld('failing', false);
    const sent = whenSessionHeld('failing', async () => { throw new Error('offline'); });
    noteSessionHeld('failing', true);
    await expect(sent).rejects.toThrow('offline');
  });
});

it('only a session the workspace does not take, or no longer gives, holds no assignments', () => {
  expect((['opening', 'saving', 'refused', 'unreadable', 'unreachable'] as const).filter(takesNoAssignments)).toEqual(['refused', 'unreadable']);
  expect(takesNoAssignments(null)).toBe(false);
});
