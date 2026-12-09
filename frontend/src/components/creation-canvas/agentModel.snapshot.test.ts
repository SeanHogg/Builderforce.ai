import { describe, expect, it } from 'vitest';
import { agentBaseModel, isAutoModel, resolveAgentModel } from './agentStatus';
import { AGENT_DEFAULT_MODEL, AGENT_TENANT_MODEL } from '@/lib/canvasReplyStyleRule';
import { creationObjectAiContext } from './creationObjectContext';
import { initialNodes } from './canvasSeed';
import type { CreationNodeData } from './types';

describe('the model-facing snapshot carries each agent\'s configured model', () => {
  it('the context lists the configured model per agent', () => {
    const context = creationObjectAiContext({ kind: 'agent', title: 'Ada', model: 'claude-3.5-sonnet', instructions: 'x' } as CreationNodeData);
    expect(context.model).toBe('claude-3.5-sonnet');
  });

  it('regression: an agent with no model, or "auto", reads as the workspace default, never an invented model', () => {
    for (const model of [undefined, '', '  ', 'auto', 'Auto']) {
      const context = creationObjectAiContext({ kind: 'agent', title: 'Ada', model, instructions: 'x' } as unknown as CreationNodeData);
      expect(context.model).toBe(AGENT_DEFAULT_MODEL);
    }
    expect(resolveAgentModel({})).toBe(AGENT_DEFAULT_MODEL);
    expect(AGENT_DEFAULT_MODEL).not.toMatch(/gpt/i);
  });

  it('regression: no gpt-4o default is written into the seeded agent', () => {
    const agents = initialNodes((key: string) => key).filter((node) => node.data.kind === 'agent');
    expect(agents.length).toBeGreaterThan(0);
    for (const agent of agents) expect(JSON.stringify(agent.data)).not.toMatch(/gpt-4o/);
  });

  it('resolveAgentModel trims, treats Auto in any case as the default, and handles non-strings', () => {
    expect(resolveAgentModel({ model: '  claude-sonnet-5  ' })).toBe('claude-sonnet-5');
    expect(resolveAgentModel({ model: 'Auto' })).toBe(AGENT_DEFAULT_MODEL);
    expect(resolveAgentModel({ model: ' auto ' })).toBe(AGENT_DEFAULT_MODEL);
    for (const model of [null, 42, {}, [], true]) expect(resolveAgentModel({ model })).toBe(AGENT_DEFAULT_MODEL);
    expect(isAutoModel('Auto')).toBe(true);
    expect(isAutoModel(' AUTO ')).toBe(true);
    expect(isAutoModel('gpt-x')).toBe(false);
  });

  it("regression: 'Auto' / ' auto ' is never sent as the agent's baseModel", () => {
    for (const model of ['auto', 'Auto', ' auto ', '', undefined]) expect(agentBaseModel(model)).toBeUndefined();
    expect(agentBaseModel(' claude-sonnet-5 ')).toBe('claude-sonnet-5');
  });

  it('regression: a tenant_model ref is never passed raw to the Brain', () => {
    expect(resolveAgentModel({ model: 'tenant_model:acme-llm' })).toBe(AGENT_TENANT_MODEL);
    expect(creationObjectAiContext({ kind: 'agent', title: 'Ada', model: 'tenant_model:acme-llm', instructions: 'x' } as unknown as CreationNodeData).model).toBe(AGENT_TENANT_MODEL);
  });

  it('regression: a newly created agent card starts on "auto", not a named model', () => {
    const context = creationObjectAiContext({ kind: 'agent', title: 'New agent', model: 'auto', instructions: '' } as unknown as CreationNodeData);
    expect(context.model).toBe(AGENT_DEFAULT_MODEL);
  });
});
