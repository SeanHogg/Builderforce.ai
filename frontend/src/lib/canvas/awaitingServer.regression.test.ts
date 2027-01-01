/** @vitest-environment jsdom */
/**
 * The first Send on a brand-new session records its outcome before the server has the session: it was answered "Session not found"
 * and the outcome was lost.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const apiRequest = vi.hoisted(() => vi.fn());
vi.mock('@/lib/apiClient', async (importOriginal) => ({ ...(await importOriginal<typeof import('@/lib/apiClient')>()), apiRequest }));

import { isSessionHeld, noteSessionHeld, SessionChangedError, whenSessionHeld } from '@/lib/activeCanvasSyncStatus';
import { clearSession, persistTenantSession } from '@/lib/auth';
import { creationSessionsApi } from '@/lib/builderforceApi';
import { reportLocalFirstFailure } from '@/lib/localFirst/reportLocalFirstFailure';
import { recordedFailure } from '@/lib/reportError';
import type { Tenant } from '@/lib/types';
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

  describe('after somebody else signed in on the same tab', () => {
    const signIn = (sub: string, tid: number) =>
      persistTenantSession(`h.${btoa(JSON.stringify({ sub, tid }))}.s`, { id: String(tid), name: 'W' } as Tenant);
    afterEach(() => clearSession());

    it.each([
      ['another person', 'bob', 1],
      ['another workspace', 'ann', 2],
    ])('regression: a write is not sent as %s', async (_who, sub, tid) => {
      signIn('ann', 1);
      noteSessionHeld('shared', false);
      const dropped = expect(creationSessionsApi.recordOutcome('shared', outcome('started'))).rejects.toBeInstanceOf(SessionChangedError);
      signIn(sub, tid);
      const own = creationSessionsApi.recordOutcome('shared', outcome('succeeded'));
      noteSessionHeld('shared', true);
      await own;
      await dropped;
      expect(apiRequest).toHaveBeenCalledTimes(1);
      expect(JSON.stringify(apiRequest.mock.calls[0])).toContain('succeeded');
    });

    it('a renewed token of the same person and workspace still sends it', async () => {
      signIn('ann', 1);
      noteSessionHeld('renewed', false);
      const sent = creationSessionsApi.recordOutcome('renewed', outcome('started'));
      persistTenantSession(`h.${btoa(JSON.stringify({ sub: 'ann', tid: 1, iat: 5 }))}.s`, { id: '1', name: 'W' } as Tenant);
      noteSessionHeld('renewed', true);
      await sent;
      expect(apiRequest).toHaveBeenCalledTimes(1);
    });

    it('regression: signing out empties what waits, also for the same person coming back, and the session is still not held', async () => {
      signIn('ann', 1);
      noteSessionHeld('left', false);
      const dropped = creationSessionsApi.recordOutcome('left', outcome('started'));
      clearSession();
      // It ends at once, so nothing that waited for it stays busy, and no reporter calls it a failure.
      const error: unknown = await dropped.catch((caught: unknown) => caught);
      expect(error).toBeInstanceOf(SessionChangedError);
      expect(recordedFailure('Recording an outcome', 'fallback')(error)).toBe('fallback');
      reportLocalFirstFailure('here', error);
      expect(isSessionHeld('left')).toBe(false);
      signIn('ann', 1);
      noteSessionHeld('left', true);
      expect(apiRequest).not.toHaveBeenCalled();
    });
  });
});

it('only a session the workspace does not take, or no longer gives, holds no assignments', () => {
  expect((['opening', 'saving', 'refused', 'unreadable', 'unreachable', 'unopened'] as const).filter(takesNoAssignments)).toEqual(['refused', 'unreadable']);
  expect(takesNoAssignments(null)).toBe(false);
});
