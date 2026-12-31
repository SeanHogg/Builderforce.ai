import { describe, expect, it } from 'vitest';
import { byoModelIds, planAgentFlow, type AgentFlowPolicy, type LocalAgentOption, type ViewerTier } from '@seanhogg/builderforce-brain-embedded';
import { agentListView, type AgentListInput } from './agentRows';
import type { PromptOptionsAgents } from './agentsTypes';
import { DEFAULT_PROMPT_OPTIONS_LABELS as L } from './types';

const CLAUDE: LocalAgentOption = { id: 'claude-code', label: 'Claude Code', available: true };
const CODEX: LocalAgentOption = { id: 'codex', label: 'Codex', available: true };
const RUNTIME: LocalAgentOption = { id: 'builderforce', label: 'BuilderForce runtime', available: true };
const GEMINI: LocalAgentOption = { id: 'gemini', label: 'Gemini CLI', available: false };
const POOL = { name: 'Builderforce PRO', detail: 'Routed per turn' };

const AUTO: AgentFlowPolicy = { mode: 'auto', disabled: [] };
const manual = (over: Partial<AgentFlowPolicy> = {}): AgentFlowPolicy => ({ mode: 'manual', disabled: [], ...over });

function view({ installed = [CLAUDE, CODEX], flow = AUTO, leads = 'default', mode = 'work', tier = 'paid', agents, ...over }: {
  installed?: LocalAgentOption[];
  flow?: AgentFlowPolicy;
  leads?: string;
  mode?: string;
  tier?: ViewerTier;
  agents?: Partial<PromptOptionsAgents>;
} & Partial<Pick<AgentListInput, 'inUse' | 'selection'>> = {}) {
  const wired: PromptOptionsAgents = {
    signedIn: tier !== 'signedOut', installed, flow, onFlowChange: () => {}, coordinator: { value: leads, onChange: () => {} }, ...agents,
  };
  return agentListView({
    agents: wired,
    agentsModel: { tier, installed, items: [], byoIds: byoModelIds([]), plan: wired.flow ? planAgentFlow(installed, wired.flow, tier) : null },
    mode: { value: mode },
    selection: { mode: 'auto' },
    inUse: POOL,
    identity: { product: 'pro', canChoose: true },
    labels: L,
    ...over,
  });
}
const states = (list: ReturnType<typeof view>) => Object.fromEntries([list.brain, ...list.agents].map((row) => [row.name, row.state]));

describe('agentListView: what each row says', () => {
  it('Auto Flow names the role each helper got', () => {
    expect(states(view())).toEqual({
      BuilderForce: 'Plans and hands out the work',
      'Claude Code': 'Executes, own subscription',
      Codex: 'Reviews, own subscription',
    });
  });

  it('BuilderForce holding one role or both says so', () => {
    expect(view({ installed: [CLAUDE] }).brain.state).toBe('Reviews');
    // Everyone switched off: BuilderForce executes and its clone reviews.
    const alone = view({ flow: { mode: 'auto', disabled: ['claude-code', 'codex'] } });
    expect(states(alone)).toEqual({ BuilderForce: 'Does the whole turn', 'Claude Code': 'own subscription', Codex: 'own subscription' });
  });

  it('a signed-out role with nothing to run on says there is no model; a model picked on this device answers that', () => {
    expect(view({ installed: [], tier: 'signedOut', inUse: null }).brain.state).toBe('Does the whole turn, no model');
    expect(view({ installed: [CLAUDE], tier: 'signedOut', inUse: null }).brain.state).toBe('Reviews, no model');
    expect(view({ installed: [], tier: 'signedOut', inUse: { name: 'Qwen', detail: '' } }).brain.state).toBe('Does the whole turn');
  });

  it('where nobody else can lead, the agents are the app team and there is no Leads control', () => {
    const list = view({ agents: { coordinator: undefined } });
    expect(states(list).Codex).toBe('Reviews, your app team');
    expect(list.brain.leads).toBeUndefined();
    expect(list.agents.every((row) => !row.leads)).toBe(true);
  });

  it('regression: an installed leader shows no role text, no model lines and inactive helps', () => {
    const list = view({ leads: 'local-agent:codex' });
    expect(states(list)).toEqual({ BuilderForce: 'Ready', 'Claude Code': 'own subscription', Codex: 'Does the whole turn on its own subscription' });
    expect(list.modelLines).toEqual([]);
    expect(list.agents.map((row) => row.controls.helps)).toEqual([
      { checked: false, disabled: true, label: 'Claude Code helps' },
      { checked: false, disabled: true, label: 'Codex helps' },
    ]);
    expect(list.note).toContain('Codex runs this chat by itself');
  });

  it('regression: a leader that cannot run is not said to run the chat by itself', () => {
    expect(view({ installed: [GEMINI, CLAUDE], leads: 'local-agent:gemini' }).note).toBeUndefined();
    expect(view({ leads: 'local-agent:gone' }).note).toBeUndefined();
  });

  it('regression: Chat has only Leads, and no note', () => {
    const list = view({ mode: 'chat', leads: 'local-agent:codex', flow: manual() });
    expect(list.columns).toEqual([]);
    expect(states(list).Codex).toBe('Answers the chat');
    expect(list.note).toBeUndefined();
    expect(view({ mode: 'chat', flow: manual() }).modelLines.map((line) => line.role)).toEqual(['main']);
  });
});

describe('agentListView: columns and controls', () => {
  it('regression: BuilderForce\'s runtime can lead but has no Helps switch and no role', () => {
    const auto = view({ installed: [RUNTIME, CLAUDE] });
    const runtime = auto.agents[0]!;
    expect(runtime).toMatchObject({ choice: 'local-agent:builderforce', leads: { checked: false, disabled: false }, controls: {}, state: 'own subscription' });
    expect(auto.brain.choice).toBe('default');
    expect(view({ installed: [RUNTIME, CLAUDE], flow: manual() }).agents[0]!.controls).toEqual({});
    // Alone it is nobody to share work with.
    expect(view({ installed: [RUNTIME] }).columns).toEqual([]);
  });

  it('Manual offers both roles on every agent that can hold one, BuilderForce included', () => {
    const list = view({ flow: manual({ executor: 'builderforce', reviewer: 'codex' }) });
    expect(list.columns).toEqual(['executor', 'reviewer']);
    expect(list.brain.controls).toMatchObject({ executor: { checked: true }, reviewer: { checked: false } });
    expect(list.agents[1]!.controls).toMatchObject({ executor: { checked: false }, reviewer: { checked: true } });
  });

  it('a surface that runs no flow has no columns, and BuilderForce does the whole turn', () => {
    const list = view({ agents: { onFlowChange: undefined } });
    expect(list.columns).toEqual([]);
    expect(list.brain.state).toBe('Does the whole turn');
  });

  it('only the agents that cannot run are folded; one that leads never is', () => {
    expect(view({ installed: [GEMINI, CLAUDE] }).folded.map((row) => [row.name, row.state])).toEqual([['Gemini CLI', 'Not installed']]);
    const leading = view({ installed: [GEMINI, CLAUDE], leads: 'local-agent:gemini' });
    expect(leading.folded).toEqual([]);
    expect(leading.agents[0]).toMatchObject({ name: 'Gemini CLI', leads: { checked: true, disabled: true } });
  });
});

describe('agentListView: model lines', () => {
  it('Manual adds a line per role BuilderForce holds, its clone reviewer included', () => {
    const list = view({ installed: [], flow: manual({ executorModel: { mode: 'model', model: 'gpt-x' } }) });
    expect(list.modelLines).toMatchObject([
      { role: 'main', caption: 'Model', name: 'Builderforce PRO', activeKey: 'auto' },
      { role: 'executor', caption: 'Executes with', name: 'gpt-x', activeKey: 'model:gpt-x' },
      { role: 'reviewer', caption: 'Reviews with', name: 'Builderforce PRO', activeKey: 'auto' },
    ]);
  });

  it('a surface with no model choice has none', () => {
    expect(view({ selection: undefined }).modelLines).toEqual([]);
  });
});
