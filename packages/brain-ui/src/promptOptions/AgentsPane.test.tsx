import { afterEach, describe, expect, it, vi } from 'vitest';
import { act, useState, type ReactElement } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import type { AgentFlowPolicy, ChatModelOptions, LocalAgentOption } from '@seanhogg/builderforce-brain-embedded';
import { PromptOptionsMenu, type PromptOptionsAgents, type PromptOptionsMenuProps } from './PromptOptionsMenu';
import { DEFAULT_PROMPT_OPTIONS_LABELS } from './types';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

let cleanup: (() => void) | undefined;
afterEach(() => {
  cleanup?.();
  cleanup = undefined;
});

function mount(ui: ReactElement): HTMLDivElement {
  const el = document.createElement('div');
  document.body.appendChild(el);
  let root: Root;
  act(() => {
    root = createRoot(el);
    root.render(ui);
  });
  cleanup = () => {
    act(() => root.unmount());
    el.remove();
  };
  return el;
}

const click = (el: Element | null | undefined) => act(() => { (el as HTMLElement).click(); });
const byText = (root: ParentNode, selector: string, text: string) =>
  [...root.querySelectorAll(selector)].find((node) => node.textContent?.includes(text)) as HTMLElement | undefined;
const options = (root: ParentNode) => [...root.querySelectorAll('.bf-pmenu__option')].map((node) => node.textContent ?? '');
const tabNames = (el: HTMLElement) => [...el.querySelectorAll('[role="tab"]')].map((node) => node.textContent);
/** A row control by its accessible name. */
const control = (el: ParentNode, name: string) => el.querySelector<HTMLButtonElement>(`button[aria-label="${name}"]`);
const row = (el: ParentNode, choice: string) => el.querySelector<HTMLElement>(`[data-agent="${choice}"]`);
/** A model line's button, by its caption. */
const line = (el: ParentNode, caption: string) => byText(el, '.bf-agents__lineBtn', caption) as HTMLButtonElement | undefined;

const CLAUDE: LocalAgentOption = { id: 'claude-code', label: 'Claude Code', available: true };
const CODEX: LocalAgentOption = { id: 'codex', label: 'Codex', available: true };
const GEMINI: LocalAgentOption = { id: 'gemini', label: 'Gemini CLI', available: false, detail: 'gemini is not on PATH' };

const OPTIONS: ChatModelOptions = {
  local: [
    { id: 'local/ollama/qwen3:8b', label: 'Qwen 3 8B', runtime: 'Ollama' },
    { id: 'local/kimi-code/kimi-for-coding', label: 'Kimi for Coding', runtime: 'Kimi Code' },
  ],
  byo: [{ id: 'claude-sonnet-5-5', vendor: 'anthropic' }],
  free: ['llama-free'],
  plan: [],
  paid: ['premium-model'],
};

const mode = (value: 'chat' | 'work') => ({
  value,
  onChange: vi.fn(),
  choices: [
    { value: 'chat', label: 'Chat', hint: 'Just answer' },
    { value: 'work', label: 'Work', hint: 'Turn it into tickets' },
  ],
});

function model(identity: { product: 'free' | 'pro'; canChoose: boolean }, extra: Partial<NonNullable<PromptOptionsMenuProps['model']>> = {}): NonNullable<PromptOptionsMenuProps['model']> {
  return { selection: { mode: 'auto' }, options: OPTIONS, onChange: vi.fn(), identity, ...extra };
}

function openMenu(props: PromptOptionsMenuProps): HTMLDivElement {
  const el = mount(<PromptOptionsMenu {...props} />);
  click(el.querySelector('.bf-pmenu__trigger'));
  return el;
}

/** The menu with the chat's model list open under BuilderForce. */
function openModels(props: PromptOptionsMenuProps): HTMLDivElement {
  const el = openMenu(props);
  click(line(el, 'Model'));
  return el;
}

const PAID = { product: 'pro', canChoose: true } as const;
const FREE = { product: 'free', canChoose: false } as const;
const FREE_WITH_ACCOUNT = { product: 'free', canChoose: true } as const;

describe('<AgentsPane> account states', () => {
  it('paid: the pool is Builderforce PRO, its catalogue is pinnable and the failover control shows', () => {
    const failover = { settings: { autoSelectOnFailover: false, failoverModels: [] }, onChange: vi.fn() };
    const el = openModels({ mode: mode('work'), model: model(PAID, { failover }), agents: { signedIn: true } });
    const rows = options(el);
    expect(rows.some((text) => text.includes('Builderforce PRO'))).toBe(true);
    expect(rows.some((text) => text.includes('llama-free'))).toBe(true);
    expect(rows.some((text) => text.includes('premium-model'))).toBe(true);
    expect(el.textContent).not.toContain('Pin a pool model');
    expect(el.querySelector('input[role=switch]')).not.toBeNull();
    expect(tabNames(el)).toContain('Agents');
  });

  it('free: the pool is Builderforce Free and the pool pin row is locked behind PRO', () => {
    const onChange = vi.fn();
    const el = openModels({ mode: mode('work'), model: model(FREE, { onChange }), agents: { signedIn: true } });
    const rows = options(el);
    expect(rows.some((text) => text.includes('Builderforce Free'))).toBe(true);
    expect(rows.some((text) => text.includes('premium-model'))).toBe(false);
    const locked = byText(el, '.bf-pmenu__option', 'Pin a pool model');
    expect(locked?.getAttribute('aria-disabled')).toBe('true');
    expect(locked?.textContent).toContain('PRO');
    click(locked);
    expect(onChange).not.toHaveBeenCalled();
    // This device and your own logins stay available.
    expect(rows.some((text) => text.includes('Qwen 3 8B'))).toBe(true);
    expect(rows.some((text) => text.includes('Kimi for Coding'))).toBe(true);
  });

  it('free: a connected account lets you pin that account\'s models', () => {
    const onChange = vi.fn();
    const el = openModels({ mode: mode('work'), model: model(FREE_WITH_ACCOUNT, { onChange }), agents: { signedIn: true } });
    const picked = byText(el, '.bf-pmenu__option', 'claude-sonnet-5-5');
    expect(picked).toBeTruthy();
    click(picked);
    expect(onChange).toHaveBeenCalledWith({ mode: 'model', model: 'claude-sonnet-5-5' });
    // Picking the chat's model ends the visit.
    expect(el.querySelector('[role="dialog"]')).toBeNull();
  });

  it('regression: free with an account, a search that matches nothing says so beside the locked pool row', () => {
    const el = openModels({ mode: mode('work'), model: model(FREE_WITH_ACCOUNT), agents: { signedIn: true } });
    expect(el.querySelector('.bf-pmenu__empty')).toBeNull();
    const search = el.querySelector<HTMLInputElement>('.bf-pmenu__search')!;
    act(() => {
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(search, 'zzz');
      search.dispatchEvent(new Event('input', { bubbles: true }));
    });
    expect(options(el)).toHaveLength(1);
    expect(byText(el, '.bf-pmenu__option', 'Pin a pool model')).toBeTruthy();
    expect(el.querySelector('.bf-pmenu__empty')?.textContent).toBe(DEFAULT_PROMPT_OPTIONS_LABELS.noModels);
  });

  it('signed out: no Builderforce pool rows, the banner offers Sign in, and Status and Spent are hidden', () => {
    const onSignIn = vi.fn();
    const el = openModels({
      mode: mode('work'),
      memory: { enabled: false, onChange: vi.fn() },
      model: model(PAID),
      agents: { signedIn: false, onSignIn },
      status: <div>plan details</div>,
      onAccountSettings: () => {},
      spend: { label: 'Spent', content: <div>spend body</div> },
    });
    expect(el.textContent).toContain('Not signed in');
    const rows = options(el);
    expect(rows.some((text) => text.includes('Builderforce'))).toBe(false);
    expect(rows.some((text) => text.includes('llama-free'))).toBe(false);
    expect(rows.some((text) => text.includes('claude-sonnet-5-5'))).toBe(false);
    expect(el.textContent).not.toContain('Pin a pool model');
    expect(tabNames(el)).toEqual(['Agents']);
    // Memory needs an account, and the row is inert.
    const memory = byText(el, '[role="checkbox"]', 'Memory') as HTMLButtonElement;
    expect(memory.disabled).toBe(true);
    expect(memory.textContent).toContain('Needs an account');
    click(byText(el, 'button', 'Sign in'));
    expect(onSignIn).toHaveBeenCalledTimes(1);
  });

  it('regression: signed out with nothing picked, the model line and the row say there is no model', () => {
    const el = openMenu({ mode: mode('work'), model: model(FREE), agents: { signedIn: false } });
    expect(line(el, 'Model')?.textContent).toContain('no model');
    expect(row(el, 'default')?.textContent).toContain('Does the whole turn, no model');
  });

  it('regression: signed-out shows your own Kimi login', () => {
    const el = openModels({ model: model(FREE), agents: { signedIn: false } });
    const rows = options(el);
    expect(rows.some((text) => text.includes('Kimi for Coding'))).toBe(true);
    expect(rows.some((text) => text.includes('Qwen 3 8B'))).toBe(true);
    const group = el.querySelector('[role="group"][aria-label="Your own logins"]');
    expect(group?.textContent).toContain('Kimi for Coding');
    expect(el.textContent).not.toContain('Hybrid');
    expect(el.textContent).not.toContain('Specific');
  });

  it('a host with no account state keeps the signed-in behaviour and its Status tab', () => {
    const el = openMenu({ mode: mode('work'), model: model(PAID), status: <div>plan details</div> });
    expect(tabNames(el)).toEqual(['Agents', 'Status']);
  });
});

describe('<AgentsPane> mode and settings', () => {
  it('shows Consolidate and Fork only in Chat mode', () => {
    const session = { canConsolidate: true, onConsolidate: vi.fn(), onFork: vi.fn() };
    const work = openMenu({ mode: mode('work'), session });
    expect(work.textContent).not.toContain('Consolidate');
    cleanup?.();
    cleanup = undefined;
    const chat = openMenu({ mode: mode('chat'), session });
    expect(chat.textContent).toContain('Consolidate');
    expect(chat.textContent).toContain('Fork');
  });

  it('picking a mode keeps the menu open, because the list below depends on it', () => {
    const picker = mode('work');
    const el = openMenu({ mode: picker, agents: { signedIn: true } });
    click(byText(el, '[role="radio"]', 'Chat'));
    expect(picker.onChange).toHaveBeenCalledWith('chat');
    expect(el.querySelector('[role="dialog"]')).not.toBeNull();
  });

  it('offers every mode the host wires, not only two', () => {
    const three = { ...mode('work'), choices: [...mode('work').choices, { value: 'plan', label: 'Plan' }] };
    const el = openMenu({ mode: three });
    expect(el.querySelectorAll('[role="radiogroup"][aria-label="Mode"] [role="radio"]')).toHaveLength(3);
  });

  it('auto-approve and memory toggle through their handlers', () => {
    const autoMode = { enabled: false, onChange: vi.fn() };
    const memory = { enabled: true, onChange: vi.fn(), describe: (on: boolean) => (on ? 'Remembers' : 'Forgets') };
    const el = openMenu({ mode: mode('work'), autoMode, memory });
    click(byText(el, '[role="checkbox"]', 'Auto mode'));
    expect(autoMode.onChange).toHaveBeenCalledWith(true);
    const memoryRow = byText(el, '[role="checkbox"]', 'Memory')!;
    expect(memoryRow.getAttribute('aria-checked')).toBe('true');
    expect(memoryRow.textContent).toContain('Remembers');
    click(memoryRow);
    expect(memory.onChange).toHaveBeenCalledWith(false);
  });
});

const AUTO: AgentFlowPolicy = { mode: 'auto', disabled: [] };
const editorAgents = (over: Partial<PromptOptionsAgents> = {}, leads = 'default'): PromptOptionsAgents => ({
  signedIn: true,
  installed: [CLAUDE, CODEX, GEMINI],
  flow: AUTO,
  onFlowChange: vi.fn(),
  coordinator: { value: leads, onChange: vi.fn() },
  ...over,
});

describe('<AgentsPane> the agent list', () => {
  it('regression: each agent is listed once', () => {
    const el = openMenu({ mode: mode('work'), model: model(PAID), agents: editorAgents() });
    const names = [...el.querySelectorAll('[data-agent]')].map((node) => node.getAttribute('data-agent'));
    expect(names).toEqual(['default', 'local-agent:claude-code', 'local-agent:codex']);
    expect(el.querySelector('select')).toBeNull();
  });

  it('Auto Flow: a row says the role its agent got, and the Helps switch writes the policy', () => {
    const onFlowChange = vi.fn();
    const el = openMenu({ mode: mode('work'), model: model(PAID), agents: editorAgents({ onFlowChange }) });
    expect(row(el, 'local-agent:claude-code')?.textContent).toContain('Executes, own subscription');
    expect(row(el, 'local-agent:codex')?.textContent).toContain('Reviews, own subscription');
    expect(row(el, 'default')?.textContent).toContain('Plans and hands out the work');
    expect(control(el, 'BuilderForce helps')).toBeNull();
    click(control(el, 'Codex helps'));
    expect(onFlowChange).toHaveBeenCalledWith({ mode: 'auto', disabled: ['codex'] });
  });

  it('the Flow switch writes Manual through onFlowChange', () => {
    const onFlowChange = vi.fn();
    const el = openMenu({ mode: mode('work'), model: model(PAID), agents: editorAgents({ onFlowChange }) });
    click(byText(el, '[role="radio"]', 'Manual'));
    expect(onFlowChange).toHaveBeenCalledWith({ mode: 'manual', disabled: [] });
  });

  it('regression: Manual - choosing the executor as reviewer swaps the two roles', () => {
    const onFlowChange = vi.fn();
    const flow: AgentFlowPolicy = { mode: 'manual', disabled: [], executor: 'claude-code', reviewer: 'codex' };
    const el = openMenu({ mode: mode('work'), model: model(PAID), agents: editorAgents({ flow, onFlowChange }) });
    expect(control(el, 'Codex reviews')?.getAttribute('aria-checked')).toBe('true');
    expect(control(el, 'Codex helps')).toBeNull();
    click(control(el, 'Codex reviews'));
    expect(onFlowChange).not.toHaveBeenCalled();
    click(control(el, 'Claude Code reviews'));
    expect(onFlowChange).toHaveBeenCalledTimes(1);
    expect(onFlowChange.mock.calls[0]![0]).toMatchObject({ mode: 'manual', executor: 'codex', reviewer: 'claude-code' });
  });

  it('regression: Manual - a role BuilderForce holds has its own model line, and a pick pins it and closes only the list', () => {
    const onFlowChange = vi.fn();
    const chat = vi.fn();
    const flow: AgentFlowPolicy = { mode: 'manual', disabled: [], executor: 'builderforce', reviewer: 'codex' };
    const el = openMenu({ mode: mode('work'), model: model(PAID, { onChange: chat }), agents: editorAgents({ flow, onFlowChange }) });
    expect([...el.querySelectorAll('.bf-agents__lineCaption')].map((node) => node.textContent)).toEqual(['Model', 'Executes with']);
    const button = line(el, 'Executes with')!;
    click(button);
    expect(button.getAttribute('aria-expanded')).toBe('true');
    click(byText(el, '.bf-pmenu__option', 'premium-model'));
    expect(onFlowChange.mock.calls[0]![0]).toMatchObject({ mode: 'manual', executor: 'builderforce', executorModel: { mode: 'model', model: 'premium-model' } });
    expect(chat).not.toHaveBeenCalled();
    expect(button.getAttribute('aria-expanded')).toBe('false');
    expect(document.activeElement).toBe(button);
    expect(el.querySelector('[role="dialog"]')).not.toBeNull();
  });

  it('regression: a role\'s model list does not reopen when BuilderForce gets the role back', () => {
    function Host() {
      const [flow, setFlow] = useState<AgentFlowPolicy>({ mode: 'manual', disabled: [], executor: 'builderforce', reviewer: 'claude-code' });
      return <PromptOptionsMenu mode={mode('work')} model={model(PAID)} agents={editorAgents({ flow, onFlowChange: setFlow })} />;
    }
    const el = mount(<Host />);
    click(el.querySelector('.bf-pmenu__trigger'));
    click(line(el, 'Executes with'));
    expect(el.querySelector('[role="listbox"]')).not.toBeNull();
    const codex = control(el, 'Codex executes')!;
    codex.focus();
    click(codex);
    expect(line(el, 'Executes with')).toBeUndefined();
    expect(document.activeElement).toBe(codex);
    click(control(el, 'BuilderForce executes'));
    expect(line(el, 'Executes with')?.getAttribute('aria-expanded')).toBe('false');
    expect(el.querySelector('[role="listbox"]')).toBeNull();
  });

  it('one model list is open at a time', () => {
    const flow: AgentFlowPolicy = { mode: 'manual', disabled: [], executor: 'builderforce', reviewer: 'codex' };
    const el = openMenu({ mode: mode('work'), model: model(PAID), agents: editorAgents({ flow }) });
    click(line(el, 'Model'));
    click(line(el, 'Executes with'));
    expect(el.querySelectorAll('[role="listbox"]')).toHaveLength(1);
    expect(line(el, 'Model')?.getAttribute('aria-expanded')).toBe('false');
  });

  it('Manual on the free tier: the role\'s list locks the pool catalogue behind PRO', () => {
    const flow: AgentFlowPolicy = { mode: 'manual', disabled: [], executor: 'builderforce', reviewer: 'codex' };
    const el = openMenu({ mode: mode('work'), model: model(FREE), agents: editorAgents({ flow }) });
    click(line(el, 'Executes with'));
    const rows = options(el);
    expect(rows.some((text) => text.includes('Builderforce Free'))).toBe(true);
    expect(rows.some((text) => text.includes('premium-model'))).toBe(false);
    expect(rows.some((text) => text.includes('Pin a pool model'))).toBe(true);
  });

  it('regression: Chat mode shows who leads and nothing about roles', () => {
    const el = openMenu({ mode: mode('chat'), model: model(PAID), agents: editorAgents() });
    expect(row(el, 'default')?.textContent).toContain('Answers the chat');
    expect(control(el, 'Claude Code leads')).not.toBeNull();
    expect(control(el, 'Claude Code helps')).toBeNull();
    expect(control(el, 'Claude Code executes')).toBeNull();
    expect(el.querySelector('[aria-label="How agents work together"]')).toBeNull();
  });

  it('regression: agents that cannot run fold into one line, with each reason inside', () => {
    const el = openMenu({ mode: mode('work'), model: model(PAID), agents: editorAgents() });
    const fold = byText(el, 'button', '1 not installed')!;
    expect(fold.getAttribute('aria-expanded')).toBe('false');
    expect(el.textContent).not.toContain('gemini is not on PATH');
    click(fold);
    expect(fold.getAttribute('aria-expanded')).toBe('true');
    expect(el.textContent).toContain('gemini is not on PATH');
    expect(control(el, 'Gemini CLI leads')?.disabled).toBe(true);
    expect(control(el, 'Gemini CLI helps')).toBeNull();
  });

  it('the header offers the host\'s agent actions', () => {
    const onRefresh = vi.fn();
    const onManage = vi.fn();
    const el = openMenu({ mode: mode('work'), model: model(PAID), agents: editorAgents({ onRefresh, onManage }) });
    click(control(el, 'Re-detect agents'));
    click(control(el, 'Manage local agents…'));
    expect(onRefresh).toHaveBeenCalledTimes(1);
    expect(onManage).toHaveBeenCalledTimes(1);
  });

  it('regression: a surface with no agents and no flow shows the BuilderForce row and its model, with nothing to switch', () => {
    const el = openMenu({ mode: mode('work'), model: model(PAID), agents: { signedIn: true } });
    expect(el.querySelectorAll('[data-agent]')).toHaveLength(1);
    expect(el.querySelector('[aria-label="How agents work together"]')).toBeNull();
    expect(el.querySelector('.bf-agents__cols')).toBeNull();
    expect(line(el, 'Model')?.textContent).toContain('Builderforce PRO');
  });

  it('assistive tech reads each column as one group: its caption owns the column\'s radios', () => {
    const flow: AgentFlowPolicy = { mode: 'manual', disabled: [], executor: 'claude-code', reviewer: 'codex' };
    const el = openMenu({ mode: mode('work'), model: model(PAID), agents: editorAgents({ flow }) });
    const owned = (name: string) => (el.querySelector(`[role="radiogroup"][aria-label="${name}"]`)?.getAttribute('aria-owns') ?? '')
      .split(' ').map((id) => document.getElementById(id)?.getAttribute('aria-label'));
    expect(owned('Leads')).toEqual(['BuilderForce leads', 'Claude Code leads', 'Codex leads']);
    expect(owned('Reviews')).toEqual(['BuilderForce reviews', 'Claude Code reviews', 'Codex reviews']);
  });
});

describe('<AgentsPane> who leads', () => {
  it('picking an installed agent sets the same local-agent persona value the run routes', () => {
    const onChange = vi.fn();
    const el = openMenu({ mode: mode('work'), model: model(PAID), agents: editorAgents({ coordinator: { value: 'default', onChange } }) });
    click(control(el, 'Claude Code leads'));
    expect(onChange).toHaveBeenCalledWith('local-agent:claude-code');
  });

  it('regression: an installed agent that leads shows no roles and no model, and nobody else helps', () => {
    const onFlowChange = vi.fn();
    const el = openMenu({ mode: mode('work'), model: model(PAID), agents: editorAgents({ onFlowChange }, 'local-agent:codex') });
    expect(row(el, 'local-agent:codex')?.textContent).toContain('Does the whole turn on its own subscription');
    expect(row(el, 'local-agent:claude-code')?.textContent).not.toContain('Executes');
    expect(el.querySelector('.bf-agents__lineBtn')).toBeNull();
    expect(el.querySelector('[role="listbox"]')).toBeNull();
    const helps = control(el, 'Claude Code helps')!;
    expect(helps.disabled).toBe(true);
    click(helps);
    expect(onFlowChange).not.toHaveBeenCalled();
    expect(el.textContent).toContain('Codex runs this chat by itself. Choose BuilderForce to share the work between agents.');
  });

  it('picking BuilderForce again returns to the Default Brain', () => {
    const onChange = vi.fn();
    const el = openMenu({ mode: mode('work'), model: model(PAID), agents: editorAgents({ coordinator: { value: 'local-agent:codex', onChange } }) });
    click(control(el, 'BuilderForce leads'));
    expect(onChange).toHaveBeenCalledTimes(1);
    expect(onChange).toHaveBeenCalledWith('default');
  });

  it('regression: a remembered agent the host no longer lists stays visible, leading and unavailable', () => {
    const el = openMenu({ mode: mode('work'), model: model(PAID), agents: editorAgents({}, 'local-agent:gone') });
    const leads = control(el, 'gone leads')!;
    expect(leads.disabled).toBe(true);
    expect(leads.getAttribute('aria-checked')).toBe('true');
    expect(row(el, 'local-agent:gone')?.textContent).toContain('Not installed');
    expect(byText(el, 'button', '1 not installed')).toBeTruthy();
  });

  it('signed out, installed agents can still lead', () => {
    const el = openMenu({ mode: mode('work'), model: model(PAID), agents: editorAgents({ signedIn: false }) });
    expect(control(el, 'Claude Code leads')?.disabled).toBe(false);
    expect(el.textContent).toContain('Not signed in');
  });

  it('regression: arrow keys walk the agents that can lead', () => {
    const el = openMenu({ mode: mode('work'), model: model(PAID), agents: editorAgents() });
    const brain = control(el, 'BuilderForce leads')!;
    brain.focus();
    act(() => { brain.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true })); });
    expect(document.activeElement).toBe(control(el, 'Claude Code leads'));
  });
});

describe('the trigger', () => {
  const trigger = (props: PromptOptionsMenuProps) => mount(<PromptOptionsMenu {...props} />).querySelector<HTMLElement>('.bf-pmenu__trigger')!;

  it('names the flow: Auto Flow with the pool, once, and Manual with the two agents', () => {
    const auto = trigger({ mode: mode('work'), model: model(FREE), agents: editorAgents() });
    expect(auto.querySelector('.bf-pmenu__flow')?.textContent).toBe('Auto Flow · Builderforce Free');
    expect(auto.querySelector('.bf-pmenu__model')).toBeNull();
    cleanup?.();
    cleanup = undefined;
    const flow: AgentFlowPolicy = { mode: 'manual', disabled: [], executor: 'builderforce', reviewer: 'codex' };
    const manual = trigger({ mode: mode('work'), model: model(FREE), agents: editorAgents({ flow }) });
    expect(manual.querySelector('.bf-pmenu__flow')?.textContent).toBe('Manual · BuilderForce → Codex');
  });

  it('regression: a leading agent is named alone, in the tooltip too', () => {
    const el = trigger({ mode: mode('work'), model: model(FREE), agents: editorAgents({}, 'local-agent:codex') });
    expect(el.querySelector('.bf-pmenu__flow')?.textContent).toBe('Codex');
    expect(el.querySelector('.bf-pmenu__model')).toBeNull();
    expect(el.title).toBe('Options · Mode: Work · Codex');
  });
});
