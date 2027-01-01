import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { WebFlowTurnInput } from '@/lib/agentFlow/webAgentFlowTurn';
import { canvasRunKey } from './canvasRunKey';
import { childRunKey } from './childTurnFields';
import { runCanvasGroupTurn, type CanvasGroupTurnContext } from './runCanvasGroupTurn';

const mocks = vi.hoisted(() => ({
  runCreationCanvasAi: vi.fn(),
  webFlowTurn: vi.fn(),
  stopRun: vi.fn(),
  dispose: vi.fn(),
}));

vi.mock('@/lib/creationCanvasAi', () => ({ runCreationCanvasAi: mocks.runCreationCanvasAi }));
vi.mock('@/lib/creationAgentChat', () => ({ runCanonicalCanvasGroupTurn: vi.fn() }));
vi.mock('@/lib/knowledge/canvasMemoryPorts', () => ({ canvasMemoryPorts: () => ({}) }));
vi.mock('./turnParticipants', () => ({ canonicalTurnAgents: () => ({ agents: [], objectIds: new Set<string>() }) }));
vi.mock('@/lib/agentFlow/webAgentFlowTurn', () => ({ webFlowTurn: mocks.webFlowTurn }));
vi.mock('@seanhogg/builderforce-brain-embedded', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@seanhogg/builderforce-brain-embedded')>()),
  stopRun: mocks.stopRun,
}));

const SESSION = 'session-flow';
const read = { name: 'canvas_read', description: '', parameters: {}, mutates: false, run: () => '' };
const write = { name: 'canvas_add', description: '', parameters: {}, mutates: true, run: () => '' };
const spawn = { name: 'spawn_agent', description: '', parameters: {}, mutates: true, run: () => '' };

function context(overrides: Partial<CanvasGroupTurnContext> = {}): CanvasGroupTurnContext {
  return {
    appendTimeline: vi.fn(() => 'row'),
    autoApplyRef: { current: false },
    canvasActions: [read, write] as never,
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
    sessionMode: 'work',
    setActiveAgentIds: vi.fn(),
    setNodes: vi.fn(),
    stage: { nodes: () => [] } as never,
    t: ((key: string) => key) as never,
    timeline: [],
    title: 'Board',
    turnToolCallsRef: { current: new Set<string>() },
    runShaping: { effort: 'balanced', thinking: false } as never,
    request: 'build it',
    requestMessageId: 'm1',
    brainId: 'brain',
    connectedAgentNodes: [],
    turnSnapshot: () => 'snapshot',
    settleBrainRun: vi.fn(),
    ...overrides,
  };
}

const pick = { model: 'm/reviewer', modelStrict: true, excludeModels: ['m/writer'], excludeModelsBinding: true as const };
const child = (role: string, n = 1) => ({ key: childRunKey(canvasRunKey(SESSION), n), n, label: 'check', task: 'review it', role, context: 'ctx', pick });

beforeEach(() => {
  mocks.runCreationCanvasAi.mockReset().mockResolvedValue('answer');
  mocks.webFlowTurn.mockReset().mockResolvedValue({ directive: 'FLOW DIRECTIVE', spawn, dispose: mocks.dispose });
  mocks.stopRun.mockReset();
  mocks.dispose.mockReset();
});

const input = (): WebFlowTurnInput => mocks.webFlowTurn.mock.calls[0]![0];

describe('runCanvasGroupTurn Agent Flow wiring', () => {
  it('regression: the World owner and delegated reviewer use the same bound inference policy', async () => {
    await runCanvasGroupTurn(context());
    const owner = mocks.runCreationCanvasAi.mock.calls.at(-1)![0];
    await input().runClone(child('review'));
    const reviewer = mocks.runCreationCanvasAi.mock.calls.at(-1)![0];
    expect(owner.stream).toBeTypeOf('function');
    expect(reviewer.stream).toBe(owner.stream);
    expect(reviewer.runKey).not.toBe(owner.runKey);
  });

  it('regression: the Brain turn gets the spawn action appended and the directive on its system block', async () => {
    await runCanvasGroupTurn(context());
    const brainTurn = mocks.runCreationCanvasAi.mock.calls.at(-1)![0];
    expect(brainTurn.canvasActions).toEqual([read, write, spawn]);
    expect(brainTurn.agentFlow).toBe('FLOW DIRECTIVE');
    expect(brainTurn.runKey).toBe(canvasRunKey(SESSION));
  });

  it('regression: a session that is not in Work mode carries no flow (the Brain alone)', async () => {
    mocks.webFlowTurn.mockResolvedValue(undefined);
    await runCanvasGroupTurn(context({ sessionMode: 'chat' }));
    const brainTurn = mocks.runCreationCanvasAi.mock.calls.at(-1)![0];
    expect(brainTurn.canvasActions).toEqual([read, write]);
    expect(brainTurn).not.toHaveProperty('agentFlow');
  });

  it('the flow is asked for with the session, the owner key and the turn\'s model pick', async () => {
    await runCanvasGroupTurn(context({ modelSelection: { mode: 'model', model: 'm/owner' } }));
    expect(input()).toMatchObject({ sessionId: SESSION, sessionMode: 'work', runKey: canvasRunKey(SESSION), ownerPick: { model: 'm/owner', modelStrict: true } });
    expect(input().childKey(2)).toBe(childRunKey(canvasRunKey(SESSION), 2));
  });

  it('regression: a child turn runs on its OWN run key with the model fields of its pick', async () => {
    await runCanvasGroupTurn(context());
    mocks.runCreationCanvasAi.mockClear();
    const report = await input().runClone(child('review'));
    expect(report).toBe('answer');
    expect(mocks.runCreationCanvasAi.mock.calls[0]![0]).toMatchObject({
      runKey: childRunKey(canvasRunKey(SESSION), 1),
      childLineage: { parentRunId: 'canvas:m1:brain', owner: 'Brain', depth: 1 },
      prompt: 'ctx\n\nreview it',
      model: 'm/reviewer',
      modelStrict: true,
      excludeModels: ['m/writer'],
      excludeModelsBinding: true,
    });
  });

  it('regression: a REVIEW child gets only the read-only canvas actions; a code child gets them all', async () => {
    await runCanvasGroupTurn(context());
    mocks.runCreationCanvasAi.mockClear();
    await input().runClone(child('review'));
    await input().runClone(child('code', 2));
    expect(mocks.runCreationCanvasAi.mock.calls[0]![0].canvasActions).toEqual([read]);
    expect(mocks.runCreationCanvasAi.mock.calls[1]![0].canvasActions).toEqual([read, write]);
  });

  it('regression: Stop of the owner turn stops the live child run by ITS key', async () => {
    await runCanvasGroupTurn(context());
    const key = childRunKey(canvasRunKey(SESSION), 1);
    let release!: (value: string) => void;
    mocks.runCreationCanvasAi.mockImplementationOnce(() => new Promise<string>((resolve) => { release = resolve; }));
    const pending = input().runClone(child('code'));
    // The owner's Stop signal is what the flow was given: aborting it stops the child.
    const signal = input().signal!;
    // The signal belongs to the AbortController realm (node), not jsdom's: an 'abort' Event built by jsdom's `Event` is a foreign Event
    // to it. Take the Event class from a probe controller's own abort event so the dispatch is same-realm.
    const probe = new AbortController();
    let abortEvent: Event | undefined;
    probe.signal.addEventListener('abort', (event) => { abortEvent = event; });
    probe.abort();
    (signal as AbortSignal & { dispatchEvent(event: Event): boolean }).dispatchEvent(new (abortEvent!.constructor as typeof Event)('abort'));
    expect(mocks.stopRun).toHaveBeenCalledWith(key);
    release('done');
    await pending;
  });

  it('regression: the flow state is disposed when the Brain turn ends, and also when it fails', async () => {
    await runCanvasGroupTurn(context());
    expect(mocks.dispose).toHaveBeenCalledTimes(1);
    mocks.dispose.mockClear();
    mocks.runCreationCanvasAi.mockRejectedValueOnce(new Error('boom'));
    await expect(runCanvasGroupTurn(context())).rejects.toThrow('boom');
    expect(mocks.dispose).toHaveBeenCalledTimes(1);
  });
});
