import { describe, expect, it } from 'vitest';
import { DEFAULT_AGENT_FLOW, planAgentFlow, type AgentFlowPolicy, type LocalAgentOption } from '@seanhogg/builderforce-brain-embedded';
import { DEFAULT_PROMPT_OPTIONS_LABELS as L } from './types';
import { flowAgentName, flowChipLabel, flowRoleModelText, fillTokens } from './agentFlowView';

const CLAUDE: LocalAgentOption = { id: 'claude-code', label: 'Claude Code', available: true };
const CODEX: LocalAgentOption = { id: 'codex', label: 'Codex', available: true };
const FREE = { product: 'free', canChoose: false } as const;

describe('flowAgentName', () => {
  it('names BuilderForce, an installed agent, and falls back to the id', () => {
    expect(flowAgentName('builderforce', [CLAUDE], L)).toBe('BuilderForce');
    expect(flowAgentName('claude-code', [CLAUDE], L)).toBe('Claude Code');
    expect(flowAgentName('mystery', [CLAUDE], L)).toBe('mystery');
  });
});

describe('flowRoleModelText', () => {
  it('says what each kind of role runs on', () => {
    expect(flowRoleModelText({ agent: 'codex', model: 'agent-own' }, [], FREE, L)).toBe('its own subscription');
    expect(flowRoleModelText({ agent: 'builderforce', model: 'none' }, [], FREE, L)).toBe('no model');
    expect(flowRoleModelText({ agent: 'builderforce', model: { mode: 'auto' } }, [], FREE, L)).toBe('Builderforce Free');
    expect(flowRoleModelText({ agent: 'builderforce', model: { mode: 'model', model: 'm1' } }, [], FREE, L)).toBe('m1');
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

describe('fillTokens', () => {
  it('leaves an unknown token literal', () => {
    expect(fillTokens('{a} and {b}', { a: 'x' })).toBe('x and {b}');
  });
});
