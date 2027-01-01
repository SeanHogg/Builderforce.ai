/** A failed turn's outcome now waits for the server to hold the session, which may never come: the reload for a stale chunk must not wait with it. */
import { expect, it, vi } from 'vitest';

const recoverIfChunkLoadError = vi.hoisted(() => vi.fn(() => false));
vi.mock('@/lib/builderforceApi', () => ({ creationSessionsApi: { recordOutcome: () => new Promise(() => undefined) } }));
vi.mock('@/lib/activity/tracker', () => ({ trackActivity: vi.fn() }));
vi.mock('@/lib/canvasHost', () => ({ canvasSurface: () => 'web' }));
vi.mock('@/lib/chunkErrorRecovery', () => ({ recoverIfChunkLoadError }));

import { noteSessionHeld } from '@/lib/activeCanvasSyncStatus';
import { settleCanvasTurnFailure, type CanvasTurnSettleContext } from './settleCanvasTurn';

it('regression: in a session still being saved, a stale chunk still reaches the guarded reload', async () => {
  noteSessionHeld('new', false);
  const error = Object.assign(new Error('Loading chunk 53615 failed.'), { name: 'ChunkLoadError' });
  settleCanvasTurnFailure({
    appendTimeline: vi.fn(), describeTurnError: () => 'failed', executiveUseCase: null, persistence: 'server', promptStartedAt: 0, request: 'r',
    requestMessageId: 'm1', resolvedScopeMode: 'canvas', scopedNodeIds: new Set<string>(), sessionId: 'new',
    setActiveAgentIds: vi.fn(), setModelRefusal: vi.fn(), setNotice: vi.fn(), turnDone: vi.fn(),
  } as unknown as CanvasTurnSettleContext, error);
  await vi.waitFor(() => expect(recoverIfChunkLoadError).toHaveBeenCalledWith(error));
});
