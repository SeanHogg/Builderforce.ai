import { describe, expect, it } from 'vitest';
import { AGENT_DEFAULT_MODEL, resolveAgentModel } from './agentStatus';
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

  it('regression: a newly created agent card starts on "auto", not a named model', () => {
    const context = creationObjectAiContext({ kind: 'agent', title: 'New agent', model: 'auto', instructions: '' } as unknown as CreationNodeData);
    expect(context.model).toBe(AGENT_DEFAULT_MODEL);
  });
});
