/** Who answers a message addressed to an agent of the workspace or to a built-in seat. */
import { beforeEach, describe, expect, it, vi } from 'vitest';

const report = vi.hoisted(() => vi.fn());
vi.mock('../observability/caughtErrorReporter', () => ({ reportCaughtError: report }));

import { BUILTIN_AGENTS } from '../agent/provisionBuiltinAgents';
import { seatPersona } from '../canvas/agents/seatPersona';
import { seatRoster } from '../kernel/TeamRoster';
import { resolveReplyingAgent, type ReplyingAgentPort } from './replyingAgent';

const CFO = BUILTIN_AGENTS.find(({ kind }) => kind === 'cfo')!;
const portOf = (over: Partial<ReplyingAgentPort> = {}): ReplyingAgentPort => ({
  agent: vi.fn(async () => ({ directives: 'You are Grace.', baseModel: 'base-1', execParams: {} })),
  listedRef: vi.fn(async (ref: string) => ref),
  nameOf: vi.fn(async () => 'Grace'),
  ...over,
});

beforeEach(() => report.mockClear());

describe('seatPersona', () => {
  it('is the persona the seat\'s own agent is created with, under the seat\'s name', () => {
    expect(seatPersona('seat:finance')).toMatchObject({ name: 'CFO', title: CFO.title, bio: CFO.bio, skills: CFO.skills });
  });

  it('regression: every seat of the team has one, Counsel and Operations included', () => {
    for (const { seat, domain } of seatRoster()) {
      const persona = seatPersona(`seat:${domain}`);
      expect(persona?.name).toBe(seat);
      expect(persona?.bio, `seat '${seat}'`).not.toBe('');
    }
    expect(seatRoster().map(({ seat }) => seat)).toEqual(expect.arrayContaining(['Counsel', 'Operations']));
  });

  it('is null for a domain the platform keeps, and for anything outside the catalog', () => {
    for (const ref of ['seat:platform', 'seat:canvas', 'seat:nowhere', 'seat:', 'cfo-t12', '']) expect(seatPersona(ref)).toBeNull();
  });
});

describe('resolveReplyingAgent', () => {
  it('regression: a built-in seat nobody fills answers in its own name, with its catalog persona and no runtime', async () => {
    const port = portOf();
    const agent = await resolveReplyingAgent(port, { agentRef: 'seat:finance', agentName: 'Somebody' }, 'the budget');
    expect(agent).toMatchObject({ actsAs: 'seat:finance', name: 'CFO', baseModel: null, hasRuntime: false });
    expect(agent!.directives).toContain('CFO');
    expect(agent!.directives).toContain(CFO.bio);
    expect(port.agent).not.toHaveBeenCalled();
  });

  it('regression: a seat the workspace has its agent in answers as that agent, by its name now', async () => {
    const port = portOf({ listedRef: async () => 'cfo-t12' });
    expect(await resolveReplyingAgent(port, { agentRef: 'seat:finance', agentName: 'CFO' }, 'the budget'))
      .toMatchObject({ actsAs: 'cfo-t12', name: 'Grace', directives: 'You are Grace.', baseModel: 'base-1', hasRuntime: true });
    expect(port.agent).toHaveBeenCalledWith('cfo-t12', 'the budget');
  });

  it('regression: a seat that is not in the catalog answers nothing, and nothing is read for it', async () => {
    const port = portOf();
    expect(await resolveReplyingAgent(port, { agentRef: 'seat:nowhere', agentName: 'CFO' }, '')).toBeNull();
    expect(port.listedRef).not.toHaveBeenCalled();
    expect(port.agent).not.toHaveBeenCalled();
  });

  it('an agent of the workspace answers as before', async () => {
    const port = portOf();
    expect(await resolveReplyingAgent(port, { agentRef: 'w-1', agentName: ' Ada ' }, 'hi'))
      .toMatchObject({ actsAs: 'w-1', name: 'Ada', directives: 'You are Grace.', hasRuntime: true });
    expect(port.listedRef).not.toHaveBeenCalled();
    const unset = portOf({ agent: async () => null });
    expect(await resolveReplyingAgent(unset, { agentRef: 'w-1' }, 'hi')).toMatchObject({ name: 'the agent', baseModel: null, directives: expect.stringContaining('the agent') });
  });

  it('regression: a read that fails is reported, and the answer goes on without it', async () => {
    const failure = new Error('offline');
    const fails = async (): Promise<never> => { throw failure; };
    expect(await resolveReplyingAgent(portOf({ listedRef: fails }), { agentRef: 'seat:finance' }, '')).toMatchObject({ actsAs: 'seat:finance', name: 'CFO' });
    expect(await resolveReplyingAgent(portOf({ agent: fails }), { agentRef: 'w-1', agentName: 'Ada' }, '')).toMatchObject({ name: 'Ada', baseModel: null });
    expect(report.mock.calls.map(([error, { operation }]) => [error, operation])).toEqual([[failure, 'listedRef'], [failure, 'agent']]);
  });
});
