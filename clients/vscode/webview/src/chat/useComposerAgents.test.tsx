// @vitest-environment jsdom
import { describe, expect, it, vi } from 'vitest';
import { createElement } from 'react';
import { flushSync } from 'react-dom';
import { createRoot } from 'react-dom/client';
import { DEFAULT_AGENT_FLOW, localAgentPersonaChoice, type AgentFlowPolicy } from '@seanhogg/builderforce-brain-embedded';
import type { PromptOptionsAgents } from '@seanhogg/builderforce-brain-ui';

const post = vi.fn();
vi.mock('../bridge/vscodeBridge', () => ({ post: (...args: unknown[]) => post(...args), request: vi.fn() }));

import { useComposerAgents } from './useComposerAgents';

function render(init: Parameters<typeof useComposerAgents>[0], onPersona = vi.fn(), sessionAgents?: PromptOptionsAgents['sessionAgents']): PromptOptionsAgents {
  let seen!: PromptOptionsAgents;
  const Probe = () => { seen = useComposerAgents(init, 'default', onPersona, sessionAgents); return null; };
  const root = createRoot(document.createElement('div'));
  flushSync(() => root.render(createElement(Probe)));
  flushSync(() => root.unmount());
  return seen;
}

describe('useComposerAgents', () => {
  it('reads the account, the installed agents and the saved policy from init', () => {
    const policy: AgentFlowPolicy = { mode: 'manual', disabled: ['codex'], executor: 'claude-code' };
    const agents = render({ signedIn: true, localAgents: [{ id: 'claude-code', label: 'Claude Code', available: true }], agentFlow: policy });
    expect(agents.signedIn).toBe(true);
    expect(agents.installed).toHaveLength(1);
    expect(agents.flow).toEqual(policy);
  });

  it('regression: the Agents tab lists the open session\'s agents, and has no such part without a session', () => {
    const sessionAgents = { assignedTitle: 'In Plan', assignTitle: 'Assign to Plan', assigned: [], others: [], onAssign: vi.fn() };
    expect(render({ signedIn: true }, vi.fn(), sessionAgents).sessionAgents).toBe(sessionAgents);
    expect(render({ signedIn: true })).not.toHaveProperty('sessionAgents');
  });

  it('falls back to Auto Flow when an older host sends no policy', () => {
    expect(render({ signedIn: false }).flow).toEqual(DEFAULT_AGENT_FLOW);
    expect(render({ signedIn: false }).installed).toEqual([]);
  });

  it('posts a changed policy through agentFlow.set and sign-in through signin', () => {
    post.mockClear();
    const agents = render({ signedIn: false });
    const next: AgentFlowPolicy = { mode: 'manual', disabled: [] };
    agents.onFlowChange!(next);
    expect(post).toHaveBeenCalledWith('agentFlow.set', { policy: next });
    agents.onSignIn!();
    expect(post).toHaveBeenCalledWith('signin');
  });

  it('the coordinator is the chat persona choice, so an installed agent is the same local-agent value the run routes', () => {
    const onPersona = vi.fn();
    const agents = render({ signedIn: true }, onPersona);
    agents.coordinator!.onChange(localAgentPersonaChoice('codex'));
    expect(onPersona).toHaveBeenCalledWith('local-agent:codex');
    expect(agents.coordinator!.value).toBe('default');
  });
});
