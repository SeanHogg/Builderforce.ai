import { beforeEach, describe, expect, it, vi } from 'vitest';
import { DEFAULT_AGENT_FLOW, type AgentFlowPorts } from '@seanhogg/builderforce-brain-embedded';

const served = vi.hoisted(() => ({ byKey: {} as Record<string, string[]> }));
const recorded = vi.hoisted(() => vi.fn());

vi.mock('@seanhogg/builderforce-brain-embedded', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@seanhogg/builderforce-brain-embedded')>()),
  servedModelsOf: (key: string) => served.byKey[key] ?? [],
}));
vi.mock('@/lib/reportError', () => ({ recordedFailure: (what: string) => (error: unknown) => { recorded(what, error); } }));
vi.mock('@/lib/workforce/publishWorkforceRuns', () => ({ publishedWorkforceFor: () => undefined }));

import { webAgentFlowPorts, webFlowTurn, type WebFlowTurnInput } from './webAgentFlowTurn';
import { noteWebFlowFacts } from './webFlowFacts';

const TASK = 'implement the parser module and add tests for it';

function ports(over: Partial<AgentFlowPorts> = {}): AgentFlowPorts {
  return {
    roster: { list: vi.fn(async () => []) },
    viewerTier: { read: async () => 'paid' },
    byoIds: { read: async () => new Set<string>() },
    flowSettings: { read: () => DEFAULT_AGENT_FLOW, watch: () => ({ dispose() {} }) },
    report: vi.fn(),
    ...over,
  };
}

function input(over: Partial<WebFlowTurnInput> = {}): WebFlowTurnInput & { runClone: ReturnType<typeof vi.fn> } {
  const runClone = vi.fn(async () => 'cloned');
  return {
    sessionId: 'session-turn',
    sessionMode: 'work',
    runKey: 'canvas:session-turn',
    ownerPick: { model: 'm/owner', modelStrict: true },
    childKey: (n: number) => `canvas:session-turn:child:${n}`,
    runClone,
    ...over,
  } as never;
}

beforeEach(() => {
  served.byKey = {};
  recorded.mockClear();
});

describe('webFlowTurn', () => {
  it('regression: only a Work turn has an Agent Flow; a chat turn reads nothing and answers alone', async () => {
    const p = ports();
    expect(await webFlowTurn(input({ sessionMode: 'chat' }), p)).toBeUndefined();
    expect(p.roster.list).not.toHaveBeenCalled();
    const work = await webFlowTurn(input(), p);
    expect(work?.directive).toEqual(expect.any(String));
    expect(work?.spawn.name).toBe('spawn_agent');
    expect(work?.spawn.mutates).toBe(true);
  });

  it('regression: a flow that cannot be read is REPORTED and the turn goes on without one', async () => {
    const broken = ports({ flowSettings: { read: () => { throw new Error('bad setting'); }, watch: () => ({ dispose() {} }) } });
    expect(await webFlowTurn(input(), broken)).toBeUndefined();
    expect(recorded).toHaveBeenCalledWith(expect.stringContaining('roles not named'), expect.any(Error));
  });

  it('regression: the owner model is the reviewer\'s to avoid, and an earlier code child\'s served models accumulate with it', async () => {
    // An INHERITED owner pick (not strict): a person's strict pin is never excluded (it is kept and told instead).
    const turn = input({ ownerPick: { model: 'm/owner' } });
    const flow = await webFlowTurn(turn, ports());
    served.byKey['canvas:session-turn:child:1'] = ['m/writer'];
    await flow!.spawn.run({ task: TASK, role: 'code', label: 'parser' });
    served.byKey['canvas:session-turn'] = ['m/owner-served'];
    await flow!.spawn.run({ task: TASK, role: 'review' });
    const reviewer = turn.runClone.mock.calls[1]![0];
    expect(reviewer).toMatchObject({ key: 'canvas:session-turn:child:2', n: 2, role: 'review' });
    expect(reviewer.pick.excludeModels).toEqual(expect.arrayContaining(['m/owner', 'm/owner-served', 'm/writer']));
    expect(reviewer.pick.excludeModelsBinding).toBe(true);
  });

  it('regression: the same-model notice reaches the caller once per turn, and a disposed turn forgets its writers', async () => {
    const onSameModelReview = vi.fn();
    const turn = input({ onSameModelReview, ownerPick: { model: 'm/owner', modelStrict: true } });
    const pinned = ports({ roster: { list: async () => [{ id: 'claude-code', label: 'Claude Code', available: true }] }, flowSettings: { read: () => ({ mode: 'manual', disabled: [], reviewer: 'builderforce', reviewerModel: { mode: 'model', model: 'm/owner' } }), watch: () => ({ dispose() {} }) } });
    const flow = await webFlowTurn(turn, pinned);
    await flow!.spawn.run({ task: TASK, role: 'review' });
    await flow!.spawn.run({ task: TASK, role: 'verify' });
    expect(onSameModelReview).toHaveBeenCalledTimes(1);
    expect(onSameModelReview).toHaveBeenCalledWith('m/owner');
    flow!.dispose();
    await flow!.spawn.run({ task: TASK, role: 'review' });
    expect(onSameModelReview).toHaveBeenCalledTimes(2);
  });
});

describe('webAgentFlowPorts', () => {
  it('regression: the viewer facts are the SESSION\'s own composer\'s, and an unnoted session is signed out', async () => {
    noteWebFlowFacts('session-ports', { tier: 'paid', byoIds: new Set(['acct/own']), localModels: ['local/bfi/a'] });
    const noted = webAgentFlowPorts('session-ports');
    expect(await noted.viewerTier.read()).toBe('paid');
    expect([...(await noted.byoIds.read())]).toEqual(['acct/own']);
    expect(await noted.localModels!.read()).toEqual(['local/bfi/a']);
    expect(await webAgentFlowPorts('session-unnoted').viewerTier.read()).toBe('signedOut');
  });
});
