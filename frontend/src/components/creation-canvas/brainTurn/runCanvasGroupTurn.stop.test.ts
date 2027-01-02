import { beforeEach, describe, expect, it, vi } from 'vitest';
import { stopRun } from '@seanhogg/builderforce-brain-embedded';
import { CanvasRunAbortedError } from '@/lib/canvasAiErrors';
import { canvasRunKey } from './canvasRunKey';
import { runCanvasGroupTurn, type CanvasGroupTurnContext } from './runCanvasGroupTurn';

const mocks = vi.hoisted(() => ({
  chosen: true,
  runCreationCanvasAi: vi.fn(),
  runCanonicalCanvasGroupTurn: vi.fn(),
  canonicalTurnAgents: vi.fn(),
  list: vi.fn(),
}));

vi.mock('@/lib/sessionAgentsApi', () => ({ sessionAgentsApi: { list: mocks.list } }));
vi.mock('@/lib/team/useTeamRoster', async () => (await import('@/test/emptyTeamRoster')).emptyTeamRosterMock());

vi.mock('@/lib/localFirst/webRequestGate', async (importOriginal) => ({
  ...await importOriginal<typeof import('@/lib/localFirst/webRequestGate')>(),
  webInferencePolicyFor: () => ({ chosen: mocks.chosen, mode: 'hybrid', snapshot: { gatewayInference: true } }),
}));
vi.mock('@/lib/creationCanvasAi', () => ({ runCreationCanvasAi: mocks.runCreationCanvasAi }));
vi.mock('@/lib/creationAgentChat', () => ({ runCanonicalCanvasGroupTurn: mocks.runCanonicalCanvasGroupTurn }));
vi.mock('@/lib/knowledge/canvasMemoryPorts', () => ({ canvasMemoryPorts: () => ({}) }));
vi.mock('./turnParticipants', () => ({ canonicalTurnAgents: mocks.canonicalTurnAgents }));

const SESSION = 'session-stop';
const specialist = (id: string) => ({ id, data: { kind: 'agent', title: id } }) as never;

function context(overrides: Partial<CanvasGroupTurnContext> = {}): CanvasGroupTurnContext {
  return {
    appendTimeline: vi.fn(() => 'row'),
    autoApplyRef: { current: false },
    canvasActions: [],
    canvasNotices: {} as never,
    describeTurnError: () => 'failed',
    evermindProjectId: null,
    journalRef: { current: { record: vi.fn() } } as never,
    memoryEnabled: false,
    modelSelection: { mode: 'auto' },
    nodes: [],
    persistence: 'local',
    resolvedScopeMode: 'canvas',
    scopedNodeIds: new Set<string>(),
    sessionId: SESSION,
    sessionMode: 'chat',
    setActiveAgentIds: vi.fn(),
    setNodes: vi.fn(),
    stage: { nodes: () => [] } as never,
    t: ((key: string) => key) as never,
    timeline: [],
    title: 'Board',
    turnToolCallsRef: { current: new Set<string>() },
    runShaping: { effort: 'balanced', thinking: false } as never,
    request: 'plan it',
    requestMessageId: 'm1',
    brainId: 'brain',
    connectedAgentNodes: [],
    turnSnapshot: () => 'snapshot',
    settleBrainRun: vi.fn(),
    ...overrides,
  };
}

beforeEach(() => {
  mocks.chosen = true;
  mocks.runCreationCanvasAi.mockReset();
  mocks.runCanonicalCanvasGroupTurn.mockReset();
  mocks.canonicalTurnAgents.mockReset();
  mocks.list.mockReset();
  mocks.canonicalTurnAgents.mockReturnValue({ agents: [], objectIds: new Set<string>() });
});

describe('runCanvasGroupTurn Stop', () => {
  it('regression: device-first Auto does not invoke a separate server agent', async () => {
    mocks.chosen = false;
    mocks.canonicalTurnAgents.mockReturnValue({ agents: [{ ref: 'cmo', name: 'CMO' }], objectIds: new Set(['cmo']) });
    mocks.runCreationCanvasAi.mockResolvedValue('local');
    await runCanvasGroupTurn(context({ persistence: 'server', connectedAgentNodes: [specialist('cmo')] }));
    expect(mocks.runCanonicalCanvasGroupTurn).not.toHaveBeenCalled();
    expect(mocks.runCreationCanvasAi).toHaveBeenCalledTimes(1);
  });

  it('regression: an agent of the session with no card answers the turn that names it', async () => {
    mocks.list.mockResolvedValue([{ agentKind: 'workforce', agentRef: 'w-1', name: 'Ada' }]);
    mocks.runCanonicalCanvasGroupTurn.mockResolvedValue({ chatId: 5, contributions: [] });
    mocks.runCreationCanvasAi.mockResolvedValue('done');
    await runCanvasGroupTurn(context({ persistence: 'server', request: '@Ada check the prices' }));
    expect(mocks.runCanonicalCanvasGroupTurn).toHaveBeenCalledWith(expect.objectContaining({ agents: [{ ref: 'w-1', name: 'Ada' }] }));
  });

  it('regression: a session whose agents cannot be read says so, and the Brain still answers', async () => {
    mocks.list.mockRejectedValue(new Error('offline'));
    mocks.runCreationCanvasAi.mockResolvedValue('the answer');
    const appendTimeline = vi.fn(() => 'row');
    await expect(runCanvasGroupTurn(context({ persistence: 'server', request: '@Ada check the prices', appendTimeline }))).resolves.toBe('the answer');
    expect(appendTimeline).toHaveBeenCalledWith('system', 'noticeAgentGroupTurnFailed', expect.objectContaining({ error: true }), 'm1:session-agents-error');
  });

  it('regression: a Stop between two specialist turns ends the sequence - no further specialist and no Brain turn starts', async () => {
    mocks.runCreationCanvasAi.mockImplementation(async () => {
      // The first specialist settles, and the Stop lands in the gap before the next turn starts (no run is live there).
      stopRun(canvasRunKey(SESSION));
      return 'first answer';
    });
    await expect(runCanvasGroupTurn(context({ connectedAgentNodes: [specialist('a'), specialist('b')] }))).rejects.toBeInstanceOf(CanvasRunAbortedError);
    expect(mocks.runCreationCanvasAi).toHaveBeenCalledTimes(1);
  });

  it('regression: a Stop during the canonical group turn starts no specialist and no Brain turn', async () => {
    mocks.canonicalTurnAgents.mockReturnValue({ agents: [{ ref: 'cmo', name: 'CMO' }], objectIds: new Set<string>() });
    mocks.runCanonicalCanvasGroupTurn.mockImplementation(async () => {
      stopRun(canvasRunKey(SESSION));
      return { chatId: 5, contributions: [] };
    });
    await expect(runCanvasGroupTurn(context({ persistence: 'server', connectedAgentNodes: [specialist('a')] }))).rejects.toBeInstanceOf(CanvasRunAbortedError);
    expect(mocks.runCreationCanvasAi).not.toHaveBeenCalled();
  });

  it('regression: the canonical group turn is handed the shared Stop signal, which a Stop aborts', async () => {
    mocks.canonicalTurnAgents.mockReturnValue({ agents: [{ ref: 'cmo', name: 'CMO' }], objectIds: new Set<string>() });
    let handed: AbortSignal | undefined;
    mocks.runCanonicalCanvasGroupTurn.mockImplementation(async (args: { signal: AbortSignal }) => {
      handed = args.signal;
      stopRun(canvasRunKey(SESSION));
      return { chatId: 5, contributions: [] };
    });
    await runCanvasGroupTurn(context({ persistence: 'server' })).catch(() => undefined);
    expect(handed?.aborted).toBe(true);
  });

  it('an unstopped turn runs the Brain turn and resolves with its answer', async () => {
    mocks.runCreationCanvasAi.mockResolvedValue('the answer');
    await expect(runCanvasGroupTurn(context())).resolves.toBe('the answer');
    expect(mocks.runCreationCanvasAi).toHaveBeenCalledTimes(1);
  });

  it('regression: a Stop of an earlier turn does not stop the next one (the watch is per sequence)', async () => {
    mocks.runCreationCanvasAi.mockResolvedValue('ok');
    stopRun(canvasRunKey(SESSION));
    await expect(runCanvasGroupTurn(context())).resolves.toBe('ok');
  });

  it('regression: a specialist failure adds a timeline row and a journal entry, and the Brain turn still runs', async () => {
    mocks.runCreationCanvasAi.mockRejectedValueOnce(new Error('boom')).mockResolvedValueOnce('brain answer');
    const appendTimeline = vi.fn(() => 'row');
    const record = vi.fn();
    const answer = await runCanvasGroupTurn(context({ appendTimeline, journalRef: { current: { record } } as never, connectedAgentNodes: [specialist('a')] }));
    expect(answer).toBe('brain answer');
    expect(appendTimeline).toHaveBeenCalledWith('system', 'noticeSpecialistTurnFailed', expect.objectContaining({ error: true }), 'm1:agent:a:error');
    expect(record).toHaveBeenCalledWith(expect.objectContaining({ ok: false, label: 'brain.specialist' }));
  });

  it('regression: pickFallbackModel reaches every turn of the sequence (the hand-off rungs need it)', async () => {
    mocks.runCreationCanvasAi.mockResolvedValue('ok');
    const pickFallbackModel = () => 'gw/next';
    await runCanvasGroupTurn(context({ pickFallbackModel }));
    expect(mocks.runCreationCanvasAi.mock.calls[0]![0]).toMatchObject({ pickFallbackModel });
  });

  it('regression: windowSources reach every turn of the sequence', async () => {
    mocks.runCreationCanvasAi.mockResolvedValue('ok');
    const windowSources = { cloud: () => 1 } as never;
    await runCanvasGroupTurn(context({ windowSources }));
    expect(mocks.runCreationCanvasAi.mock.calls[0]![0]).toMatchObject({ windowSources });
  });
});
