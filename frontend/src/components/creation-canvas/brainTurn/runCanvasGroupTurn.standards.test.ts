/**
 * A canvas clone child passes THE child seam (`spawnChild` → `prepareChildStart`), as the editor, cloud and on-prem children do. It
 * keeps the canvas's own standing (its system block); from the seam it takes the lineage and, for a `code` / `review` role only,
 * the engineering standards block, read exactly once (D8 §2.2).
 */
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { STANDARDS_SECTION_HEADING } from '@builderforce/agent-tools';
import type { WebFlowTurnInput } from '@/lib/agentFlow/webAgentFlowTurn';
import { canvasRunKey } from './canvasRunKey';
import { childRunKey } from './childTurnFields';
import { runCanvasGroupTurn, type CanvasGroupTurnContext } from './runCanvasGroupTurn';

const mocks = vi.hoisted(() => ({ runCreationCanvasAi: vi.fn(), webFlowTurn: vi.fn() }));

vi.mock('@/lib/creationCanvasAi', () => ({ runCreationCanvasAi: mocks.runCreationCanvasAi }));
vi.mock('@/lib/creationAgentChat', () => ({ runCanonicalCanvasGroupTurn: vi.fn() }));
vi.mock('@/lib/knowledge/canvasMemoryPorts', () => ({ canvasMemoryPorts: () => ({}) }));
vi.mock('./turnParticipants', () => ({ canonicalTurnAgents: () => ({ agents: [], objectIds: new Set<string>() }) }));
vi.mock('@/lib/agentFlow/webAgentFlowTurn', () => ({ webFlowTurn: mocks.webFlowTurn }));

const SESSION = 'session-standards';
const spawn = { name: 'spawn_agent', description: '', parameters: {}, mutates: true, run: () => '' };

function context(): CanvasGroupTurnContext {
  return {
    appendTimeline: vi.fn(() => 'row'), autoApplyRef: { current: false }, canvasActions: [] as never, canvasNotices: {} as never,
    describeTurnError: () => 'failed', evermindProjectId: null, journalRef: { current: { record: vi.fn() } } as never,
    memoryEnabled: false, modelSelection: { mode: 'auto' }, nodes: [], persistence: 'local', resolvedScopeMode: 'canvas',
    scopedNodeIds: new Set<string>(), sessionId: SESSION, sessionMode: 'work', setActiveAgentIds: vi.fn(), setNodes: vi.fn(),
    stage: { nodes: () => [] } as never, t: ((key: string) => key) as never, timeline: [], title: 'Board',
    turnToolCallsRef: { current: new Set<string>() }, runShaping: { effort: 'balanced', thinking: false } as never,
    request: 'build it', requestMessageId: 'm1', brainId: 'brain', connectedAgentNodes: [], turnSnapshot: () => 'snapshot',
    settleBrainRun: vi.fn(),
  };
}

const child = (role: string) => ({ key: childRunKey(canvasRunKey(SESSION), 1), n: 1, label: 'slice', task: 'do it', role, pick: {} as never });
const blocks = (text: unknown): number => String(text ?? '').split(STANDARDS_SECTION_HEADING).length - 1;

/** The options the clone child's run was started with. */
async function childRun(role: string): Promise<{ childStandards?: string; prompt: string; childLineage?: unknown }> {
  await runCanvasGroupTurn(context());
  mocks.runCreationCanvasAi.mockClear();
  await (mocks.webFlowTurn.mock.calls[0]![0] as WebFlowTurnInput).runClone(child(role));
  return mocks.runCreationCanvasAi.mock.calls[0]![0];
}

beforeEach(() => {
  mocks.runCreationCanvasAi.mockReset().mockResolvedValue('answer');
  mocks.webFlowTurn.mockReset().mockResolvedValue({ directive: 'FLOW', spawn, dispose: vi.fn() });
});

describe('canvas clone child standards', () => {
  it.each(['code', 'review'])('regression: a %s clone child reads the engineering standards exactly once', async (role) => {
    const run = await childRun(role);
    expect(blocks(run.childStandards)).toBe(1);
    expect(blocks(run.prompt)).toBe(0);
  });

  it.each(['chat', 'explore', 'plan'])('regression: a %s clone child gets nothing new: no standards, no second standing', async (role) => {
    const run = await childRun(role);
    expect(run).not.toHaveProperty('childStandards');
    expect(run).not.toHaveProperty('childStanding');
  });

  it('regression: the clone child keeps its brief as its prompt and the seam\'s lineage (parent, owner, depth 1)', async () => {
    const run = await childRun('code');
    expect(run.prompt).toContain('do it');
    expect(run.childLineage).toMatchObject({ depth: 1 });
  });

  it('the Brain owner turn carries no child standards', async () => {
    await runCanvasGroupTurn(context());
    expect(mocks.runCreationCanvasAi.mock.calls.at(-1)![0]).not.toHaveProperty('childStandards');
  });
});
