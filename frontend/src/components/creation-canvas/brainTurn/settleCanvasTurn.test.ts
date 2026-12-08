import { beforeEach, describe, expect, it, vi } from 'vitest';
import { CanvasRunAbortedError } from '@/lib/canvasAiErrors';
import { reportOutcomeFailure, reportTurnSetupFailure, settleCanvasTurnFailure, type CanvasTurnSettleContext } from './settleCanvasTurn';

const mocks = vi.hoisted(() => ({ recordOutcome: vi.fn() }));

vi.mock('@/lib/builderforceApi', () => ({ creationSessionsApi: { recordOutcome: mocks.recordOutcome } }));
vi.mock('@/lib/activity/tracker', () => ({ trackActivity: vi.fn() }));
vi.mock('@/lib/canvasHost', () => ({ canvasSurface: () => 'web' }));

function context(overrides: Partial<CanvasTurnSettleContext> = {}): CanvasTurnSettleContext {
  return {
    appendTimeline: vi.fn(() => 'row'),
    describeTurnError: () => 'failed',
    executiveUseCase: null,
    executiveWorkflow: null,
    persistence: 'server',
    promptStartedAt: performance.now(),
    request: 'plan it',
    requestMessageId: 'm1',
    resolvedScopeMode: 'canvas',
    scopedNodeIds: new Set<string>(),
    sessionId: 's1',
    setActiveAgentIds: vi.fn(),
    setModelRefusal: vi.fn(),
    setNotice: vi.fn(),
    turnDone: vi.fn(),
    ...overrides,
  } as unknown as CanvasTurnSettleContext;
}

// Braces: an arrow that RETURNS the mock would make vitest call it as the teardown (a rejected value would then fail the test).
beforeEach(() => { mocks.recordOutcome.mockReset(); });

describe('settleCanvasTurnFailure', () => {
  it('regression: a stopped turn records the prompt.evaluate failed {stopped:true} outcome against the request id', () => {
    mocks.recordOutcome.mockResolvedValue(undefined);
    settleCanvasTurnFailure(context(), new CanvasRunAbortedError());
    expect(mocks.recordOutcome).toHaveBeenCalledWith('s1', expect.objectContaining({ correlationId: 'm1', action: 'prompt.evaluate', phase: 'failed', actorType: 'user', metadata: { stopped: true } }));
  });

  it('a stopped turn on a device-only board records nothing', () => {
    settleCanvasTurnFailure(context({ persistence: 'local' }), new CanvasRunAbortedError());
    expect(mocks.recordOutcome).not.toHaveBeenCalled();
  });

  it('regression: a failed outcome write is reported to the journal, never swallowed', async () => {
    mocks.recordOutcome.mockRejectedValue(new Error('offline'));
    const record = vi.fn();
    settleCanvasTurnFailure(context({ journalRef: { current: { record } } as never }), new CanvasRunAbortedError());
    await Promise.resolve();
    await Promise.resolve();
    expect(record).toHaveBeenCalledWith(expect.objectContaining({ label: 'prompt.outcome', ok: false, detail: 'offline' }));
  });
});

describe('reportOutcomeFailure / reportTurnSetupFailure', () => {
  it('reportOutcomeFailure records the reason in the journal, and tolerates a board with no journal', () => {
    const record = vi.fn();
    reportOutcomeFailure({ current: { record } } as never, new Error('offline'));
    expect(record).toHaveBeenCalledWith(expect.objectContaining({ kind: 'turn', label: 'prompt.outcome', ok: false, detail: 'offline' }));
    expect(() => reportOutcomeFailure(undefined, 'plain failure')).not.toThrow();
  });

  it('regression: a turn that threw while setting itself up is narrated by the notice and the journal, with no span to close', () => {
    const record = vi.fn();
    const setNotice = vi.fn();
    const setActiveAgentIds = vi.fn();
    reportTurnSetupFailure({ describeTurnError: () => 'could not start', journalRef: { current: { record } } as never, setActiveAgentIds, setNotice }, new Error('boom'));
    expect(record).toHaveBeenCalledWith(expect.objectContaining({ kind: 'turn', label: 'brain.turn', ok: false, detail: 'could not start' }));
    expect(setNotice).toHaveBeenCalledWith('could not start');
    expect(setActiveAgentIds).toHaveBeenCalledWith(new Set());
  });
});
