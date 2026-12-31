import { describe, expect, it } from 'vitest';
import { DEFAULT_AGENT_FLOW, planAgentFlow, type AgentFlowPolicy, type LocalAgentOption } from '@seanhogg/builderforce-brain-embedded';
import { DEFAULT_PROMPT_OPTIONS_LABELS as L } from './types';
import { activeFlow, flowAgentName, flowChipLabel, leadingAgent, triggerText } from './agentFlowView';
import type { PromptOptionsAgents } from './agentsTypes';

const CLAUDE: LocalAgentOption = { id: 'claude-code', label: 'Claude Code', available: true };
const CODEX: LocalAgentOption = { id: 'codex', label: 'Codex', available: true };
/** BuilderForce's own installed runtime: the planner never picks it. */
const RUNTIME: LocalAgentOption = { id: 'builderforce', label: 'BuilderForce runtime', available: true };

describe('flowAgentName', () => {
  it('names BuilderForce, an installed agent, and falls back to the id', () => {
    expect(flowAgentName('builderforce', [CLAUDE], L)).toBe('BuilderForce');
    expect(flowAgentName('claude-code', [CLAUDE], L)).toBe('Claude Code');
    expect(flowAgentName('mystery', [CLAUDE], L)).toBe('mystery');
  });
});

describe('flowChipLabel', () => {
  const chip = (policy: AgentFlowPolicy, agents: LocalAgentOption[], modelName?: string) =>
    flowChipLabel({ plan: planAgentFlow(agents, policy, 'free'), policy, agents, labels: L, ...(modelName ? { modelName } : {}) });

  it('Auto Flow names what BuilderForce runs on', () => {
    expect(chip(DEFAULT_AGENT_FLOW, [CLAUDE], 'Builderforce Free')).toBe('Auto Flow · Builderforce Free');
    expect(chip(DEFAULT_AGENT_FLOW, [CLAUDE])).toBe('Auto Flow');
  });

  it('Manual names the executor and the reviewer', () => {
    const policy: AgentFlowPolicy = { mode: 'manual', disabled: [], executor: 'builderforce', reviewer: 'codex' };
    expect(chip(policy, [CODEX])).toBe('Manual · BuilderForce → Codex');
  });

  it('regression: a clone reviewer holding the person\'s model pin reads like the solo/clone case, never "BuilderForce → BuilderForce"', () => {
    const pinned: AgentFlowPolicy = { mode: 'manual', disabled: [], executor: 'builderforce', reviewerModel: { mode: 'model', model: 'gpt-x' } };
    const plan = planAgentFlow([], pinned, 'paid');
    expect(plan.reviewer).toMatchObject({ agent: 'builderforce', clone: true });
    const unpinned: AgentFlowPolicy = { mode: 'manual', disabled: [], executor: 'builderforce' };
    const label = flowChipLabel({ plan, policy: pinned, agents: [], labels: L });
    expect(label).toBe(flowChipLabel({ plan: planAgentFlow([], unpinned, 'paid'), policy: unpinned, agents: [], labels: L }));
    expect(label).not.toContain('BuilderForce → BuilderForce');
  });
});

const WORK = { value: 'work' };
const CHAT = { value: 'chat' };
const MANUAL: AgentFlowPolicy = { mode: 'manual', disabled: [], executor: 'builderforce', reviewer: 'codex' };
const host = (over: Partial<PromptOptionsAgents> = {}): PromptOptionsAgents => ({
  signedIn: true, installed: [CLAUDE, CODEX], flow: DEFAULT_AGENT_FLOW, onFlowChange: () => {}, coordinator: { value: 'default', onChange: () => {} }, ...over,
});

describe('leadingAgent', () => {
  it('is nobody while BuilderForce leads, and keeps an agent the host no longer lists', () => {
    expect(leadingAgent(host())).toBeUndefined();
    expect(leadingAgent(undefined)).toBeUndefined();
    expect(leadingAgent(host({ coordinator: { value: 'local-agent:codex', onChange: () => {} } }))).toBe(CODEX);
    expect(leadingAgent(host({ coordinator: { value: 'local-agent:gone', onChange: () => {} } }))).toEqual({ id: 'gone', label: 'gone', available: false });
  });
});

describe('activeFlow', () => {
  it('regression: no Flow without someone to help, except in Manual, so nobody is stuck in it', () => {
    expect(activeFlow(host(), WORK)).toBe(DEFAULT_AGENT_FLOW);
    expect(activeFlow(host({ installed: [] }), WORK)).toBeUndefined();
    expect(activeFlow(host({ installed: [{ ...CLAUDE, available: false }, RUNTIME] }), WORK)).toBeUndefined();
    expect(activeFlow(host({ installed: [], flow: MANUAL }), WORK)).toBe(MANUAL);
  });

  it('is off in Chat, while an installed agent leads, and where the surface runs no flow', () => {
    expect(activeFlow(host(), CHAT)).toBeUndefined();
    expect(activeFlow(host({ coordinator: { value: 'local-agent:codex', onChange: () => {} } }), WORK)).toBeUndefined();
    expect(activeFlow(host({ onFlowChange: undefined }), WORK)).toBeUndefined();
  });
});

describe('triggerText', () => {
  const text = (agents: PromptOptionsAgents, mode = WORK, modelName: string | undefined = 'Builderforce Free') => {
    const installed = agents.installed ?? [];
    return triggerText({ agents, mode, modelName, labels: L, agentsModel: { installed, plan: agents.flow ? planAgentFlow(installed, agents.flow, 'free') : null } });
  };

  it('regression: an installed leader is named alone, in Work and in Chat', () => {
    const agents = host({ installed: [RUNTIME, CODEX], coordinator: { value: 'local-agent:builderforce', onChange: () => {} } });
    expect(text(agents)).toEqual({ who: 'BuilderForce runtime' });
    expect(text(agents, CHAT)).toEqual({ who: 'BuilderForce runtime' });
  });

  it('regression: with nobody to help, Auto says the model only', () => {
    expect(text(host({ installed: [] }))).toEqual({ model: 'Builderforce Free' });
    expect(text(host(), CHAT)).toEqual({ model: 'Builderforce Free' });
  });

  it('regression: the Auto Flow chip already names the model, so it is not said twice', () => {
    expect(text(host())).toEqual({ who: 'Auto Flow · Builderforce Free' });
    expect(text(host({ flow: MANUAL }))).toEqual({ who: 'Manual · BuilderForce → Codex', model: 'Builderforce Free' });
  });

  it('signed out with nothing picked says no model', () => {
    expect(triggerText({ agents: host({ installed: [] }), mode: WORK, modelName: undefined, labels: L, agentsModel: { installed: [], plan: null } })).toEqual({});
  });
});
