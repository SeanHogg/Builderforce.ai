import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { describe, expect, it } from 'vitest';
import { byoIdsOfModelOptions, byoModelIds, DEFAULT_MODEL_IDENTITY } from '@seanhogg/builderforce-brain-embedded';
import { DEFAULT_PROMPT_OPTIONS_LABELS } from './types';
import { useAgentsModel, type AgentsModel } from './useAgentsModel';
import type { PromptOptionsAgents } from './agentsTypes';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

function Probe({ agents, sink }: { agents: PromptOptionsAgents; sink: AgentsModel[] }) {
  sink.push(useAgentsModel(agents, undefined, DEFAULT_PROMPT_OPTIONS_LABELS, DEFAULT_MODEL_IDENTITY));
  return null;
}

describe('useAgentsModel', () => {
  it('regression: the tier, model list and flow plan are derived once and keep their identity across a re-render', () => {
    const host = document.createElement('div');
    const root = createRoot(host);
    const sink: AgentsModel[] = [];
    const agents: PromptOptionsAgents = { signedIn: false };
    act(() => { root.render(<Probe agents={agents} sink={sink} />); });
    act(() => { root.render(<Probe agents={agents} sink={sink} />); });
    expect(sink.length).toBeGreaterThanOrEqual(2);
    expect(sink[sink.length - 1]).toBe(sink[0]);
    expect(sink[0]!.tier).toBe('signedOut');
    expect(sink[0]!.items).toEqual([]);
    expect(sink[0]!.plan).toBeNull();
    act(() => root.unmount());
  });

  it('regression: byoIds come from the SAME built items as the model list, equal to the shared derivation over the options', () => {
    const options = { local: [], byo: [{ id: 'claude-sonnet-5-5', vendor: 'anthropic' }], free: [], plan: [], paid: [] };
    const host = document.createElement('div');
    const root = createRoot(host);
    const sink: AgentsModel[] = [];
    function WithModel() {
      sink.push(useAgentsModel({ signedIn: true }, { options } as never, DEFAULT_PROMPT_OPTIONS_LABELS, DEFAULT_MODEL_IDENTITY));
      return null;
    }
    act(() => { root.render(<WithModel />); });
    const last = sink[sink.length - 1]!;
    expect([...last.byoIds]).toEqual([...byoIdsOfModelOptions(options, DEFAULT_PROMPT_OPTIONS_LABELS, DEFAULT_MODEL_IDENTITY)]);
    expect([...last.byoIds]).toEqual([...byoModelIds(last.items)]);
    act(() => root.unmount());
  });
});
