import { beforeEach, describe, expect, it, vi } from 'vitest';
import { reportTurnSetupFailure, settleCanvasTurnFailure, type CanvasTurnSettleContext } from './settleCanvasTurn';

const mocks = vi.hoisted(() => ({ recoverIfChunkLoadError: vi.fn(() => false), recordOutcome: vi.fn() }));

vi.mock('@/lib/builderforceApi', () => ({ creationSessionsApi: { recordOutcome: mocks.recordOutcome } }));
vi.mock('@/lib/activity/tracker', () => ({ trackActivity: vi.fn() }));
vi.mock('@/lib/canvasHost', () => ({ canvasSurface: () => 'web' }));
vi.mock('@/lib/chunkErrorRecovery', () => ({ recoverIfChunkLoadError: mocks.recoverIfChunkLoadError }));

function context(persistence: 'local' | 'server' = 'local'): CanvasTurnSettleContext {
  return {
    appendTimeline: vi.fn(() => 'row'),
    describeTurnError: () => 'Loading chunk 53615 failed.',
    executiveUseCase: null,
    executiveWorkflow: null,
    persistence,
    promptStartedAt: performance.now(),
    request: 'build a website about christmas',
    requestMessageId: 'm1',
    resolvedScopeMode: 'canvas',
    scopedNodeIds: new Set<string>(),
    sessionId: 's1',
    setActiveAgentIds: vi.fn(),
    setModelRefusal: vi.fn(),
    setNotice: vi.fn(),
    turnDone: vi.fn(),
  } as unknown as CanvasTurnSettleContext;
}

const staleChunk = () => Object.assign(
  new Error('Loading chunk 53615 failed.\n(error: https://builderforce.ai/_next/static/chunks/53615.90a1a127762d241f.js)'),
  { name: 'ChunkLoadError' },
);

beforeEach(() => {
  mocks.recoverIfChunkLoadError.mockClear();
  mocks.recordOutcome.mockReset();
});

describe('a Brain turn that failed on a stale deploy chunk', () => {
  it('regression: the failed turn is still recorded, then handed to the chunk recovery (the guarded reload)', async () => {
    const ctx = context();
    const error = staleChunk();
    settleCanvasTurnFailure(ctx, error);
    expect(ctx.turnDone).toHaveBeenCalledWith({ ok: false, detail: 'Loading chunk 53615 failed.' });
    expect(ctx.setNotice).toHaveBeenCalledWith('Loading chunk 53615 failed.');
    await vi.waitFor(() => expect(mocks.recoverIfChunkLoadError).toHaveBeenCalledWith(error));
  });

  it('regression: on a server board the recovery waits for the failed outcome to be written (a reload must not cut it off)', async () => {
    let settle: () => void = () => undefined;
    mocks.recordOutcome.mockReturnValue(new Promise<void>((resolve) => { settle = resolve; }));
    const error = staleChunk();
    settleCanvasTurnFailure(context('server'), error);
    await Promise.resolve();
    await Promise.resolve();
    expect(mocks.recordOutcome).toHaveBeenCalledTimes(1);
    expect(mocks.recoverIfChunkLoadError).not.toHaveBeenCalled();
    settle();
    await vi.waitFor(() => expect(mocks.recoverIfChunkLoadError).toHaveBeenCalledWith(error));
  });

  it('a failed outcome write still lets the recovery run', async () => {
    mocks.recordOutcome.mockRejectedValue(new Error('offline'));
    const error = staleChunk();
    settleCanvasTurnFailure(context('server'), error);
    await vi.waitFor(() => expect(mocks.recoverIfChunkLoadError).toHaveBeenCalledWith(error));
  });

  it('regression: a turn that failed while setting itself up reaches the recovery too', () => {
    const error = staleChunk();
    reportTurnSetupFailure({ describeTurnError: () => 'x', setActiveAgentIds: vi.fn(), setNotice: vi.fn() }, error);
    expect(mocks.recoverIfChunkLoadError).toHaveBeenCalledWith(error);
  });
});
