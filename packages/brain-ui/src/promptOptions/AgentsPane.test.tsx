import { afterEach, describe, expect, it, vi } from 'vitest';
import { act, type ReactElement } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import type { AgentFlowPolicy, ChatModelOptions, LocalAgentOption } from '@seanhogg/builderforce-brain-embedded';
import { PromptOptionsMenu, type PromptOptionsAgents, type PromptOptionsMenuProps } from './PromptOptionsMenu';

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

const PAID = { product: 'pro', canChoose: true } as const;
const FREE = { product: 'free', canChoose: false } as const;
const FREE_WITH_ACCOUNT = { product: 'free', canChoose: true } as const;

describe('<AgentsPane> account states', () => {
  it('paid: the pool is Builderforce PRO, its catalogue is pinnable and the failover control shows', () => {
    const failover = { settings: { autoSelectOnFailover: false, failoverModels: [] }, onChange: vi.fn() };
    const el = openMenu({ mode: mode('work'), model: model(PAID, { failover }), agents: { signedIn: true } });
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
    const el = openMenu({ mode: mode('work'), model: model(FREE, { onChange }), agents: { signedIn: true } });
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
    const el = openMenu({ mode: mode('work'), model: model(FREE_WITH_ACCOUNT, { onChange }), agents: { signedIn: true } });
    const row = byText(el, '.bf-pmenu__option', 'claude-sonnet-5-5');
    expect(row).toBeTruthy();
    click(row);
    expect(onChange).toHaveBeenCalledWith({ mode: 'model', model: 'claude-sonnet-5-5' });
  });

  it('signed out: no Builderforce pool rows, the banner offers Sign in, and Status and Spent are hidden', () => {
    const onSignIn = vi.fn();
    const el = openMenu({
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

  it('regression: signed-out shows your own Kimi login', () => {
    const el = openMenu({ model: model(FREE), agents: { signedIn: false } });
    const rows = options(el);
    expect(rows.some((text) => text.includes('Kimi for Coding'))).toBe(true);
    expect(rows.some((text) => text.includes('Qwen 3 8B'))).toBe(true);
    const group = el.querySelector('[role="group"][aria-label="Your own logins"]');
    expect(group?.textContent).toContain('Kimi for Coding');
    expect(el.textContent).not.toContain('Hybrid');
    expect(el.textContent).not.toContain('Specific');
  });

  it('a host with no account state (Rovr) keeps the signed-in behaviour and its Status tab', () => {
    const el = openMenu({ mode: mode('work'), model: model(PAID), status: <div>plan details</div> });
    expect(tabNames(el)).toEqual(['Agents', 'Status']);
  });
});

describe('<AgentsPane> Mode', () => {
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

  it('picking a mode keeps the menu open, because the roles below depend on it', () => {
    const picker = mode('work');
    const el = openMenu({ mode: picker, agents: { signedIn: true } });
    click(byText(el, '[role="radio"]', 'Chat'));
    expect(picker.onChange).toHaveBeenCalledWith('chat');
    expect(el.querySelector('[role="dialog"]')).not.toBeNull();
  });
});

describe('<AgentsPane> flow, roles and installed agents', () => {
  const agentsWith = (flow: AgentFlowPolicy, onFlowChange = vi.fn(), extra: Partial<PromptOptionsAgents> = {}): PromptOptionsAgents => ({
    signedIn: true,
    installed: [CLAUDE, CODEX, GEMINI],
    flow,
    onFlowChange,
    ...extra,
  });
  const AUTO: AgentFlowPolicy = { mode: 'auto', disabled: [] };

  it('Auto Flow shows the plan read-only: the executor and the reviewer, each on its own subscription', () => {
    const el = openMenu({ mode: mode('work'), model: model(PAID), agents: agentsWith(AUTO) });
    const roles = el.querySelector('.bf-agents__roles');
    expect(roles?.textContent).toContain('Claude Code');
    expect(roles?.textContent).toContain('Codex');
    expect(roles?.textContent).toContain('its own subscription');
    expect(el.querySelector('select')).toBeNull();
  });

  it('the Flow switch writes Manual through onFlowChange', () => {
    const onFlowChange = vi.fn();
    const el = openMenu({ mode: mode('work'), model: model(PAID), agents: agentsWith(AUTO, onFlowChange) });
    click(byText(el, '[role="radio"]', 'Manual'));
    expect(onFlowChange).toHaveBeenCalledWith({ mode: 'manual', disabled: [] });
  });

  it('Manual: choosing the executor as reviewer swaps the two roles', () => {
    const onFlowChange = vi.fn();
    const policy: AgentFlowPolicy = { mode: 'manual', disabled: [], executor: 'claude-code', reviewer: 'codex' };
    const el = openMenu({ mode: mode('work'), model: model(PAID), agents: agentsWith(policy, onFlowChange) });
    const reviewer = byText(el, 'label', 'Reviews changes')!.querySelector('select') as HTMLSelectElement;
    expect(reviewer.value).toBe('codex');
    act(() => {
      reviewer.value = 'claude-code';
      reviewer.dispatchEvent(new Event('change', { bubbles: true }));
    });
    expect(onFlowChange).toHaveBeenCalledTimes(1);
    expect(onFlowChange.mock.calls[0]![0]).toMatchObject({ mode: 'manual', executor: 'codex', reviewer: 'claude-code' });
  });

  it('Manual: a model select shows only for a role BuilderForce holds, and pins through pinRoleModel', () => {
    const onFlowChange = vi.fn();
    const held: AgentFlowPolicy = { mode: 'manual', disabled: [], executor: 'builderforce', reviewer: 'codex' };
    const el = openMenu({ mode: mode('work'), model: model(PAID), agents: agentsWith(held, onFlowChange) });
    const selects = [...el.querySelectorAll('select[aria-label^="Model for"]')] as HTMLSelectElement[];
    expect(selects).toHaveLength(1);
    expect(selects[0]!.getAttribute('aria-label')).toBe('Model for Executes');
    // The reviewer is Codex: it runs on its own model.
    expect(el.textContent).toContain("Uses Codex's own model");
    act(() => {
      selects[0]!.value = 'model:premium-model';
      selects[0]!.dispatchEvent(new Event('change', { bubbles: true }));
    });
    expect(onFlowChange.mock.calls[0]![0]).toMatchObject({ mode: 'manual', executor: 'builderforce', executorModel: { mode: 'model', model: 'premium-model' } });
  });

  it('Manual on the free tier: the role model select locks the pool catalogue behind PRO', () => {
    const held: AgentFlowPolicy = { mode: 'manual', disabled: [], executor: 'builderforce', reviewer: 'codex' };
    const el = openMenu({ mode: mode('work'), model: model(FREE), agents: agentsWith(held) });
    const select = el.querySelector('select[aria-label^="Model for"]') as HTMLSelectElement;
    const labels = [...select.querySelectorAll('option')].map((option) => option.textContent);
    expect(labels).toContain('Builderforce Free');
    expect(labels).not.toContain('premium-model');
    expect(labels.some((label) => label?.includes('Pin a pool model'))).toBe(true);
  });

  it('Chat mode hides the roles and says why', () => {
    const el = openMenu({ mode: mode('chat'), model: model(PAID), agents: agentsWith(AUTO) });
    expect(el.querySelector('.bf-agents__roles')).toBeNull();
    expect(el.textContent).toContain('Chat answers only, so nobody executes or reviews');
    expect(el.querySelector('.bf-pmenu__flow')).toBeNull();
  });

  it('the Installed agents toggles write setAgentAllowed, and an agent that cannot run is inert with its reason', () => {
    const onFlowChange = vi.fn();
    const el = openMenu({ mode: mode('work'), model: model(PAID), agents: agentsWith(AUTO, onFlowChange) });
    click(el.querySelector('[aria-label="Codex may take part"]'));
    expect(onFlowChange).toHaveBeenCalledWith({ mode: 'auto', disabled: ['codex'] });
    const gemini = el.querySelector('[aria-label="Gemini CLI may take part"]') as HTMLButtonElement;
    expect(gemini.disabled).toBe(true);
    expect(el.textContent).toContain('gemini is not on PATH');
  });

  it('on the web (no installed agents, no policy) the tab holds the mode and the model list only', () => {
    const el = openMenu({ mode: mode('work'), model: model(PAID), agents: { signedIn: true } });
    expect(el.querySelector('[aria-label="How agents work together"]')).toBeNull();
    expect(el.textContent).not.toContain('Installed agents');
    expect(el.textContent).not.toContain('Roles');
    expect(options(el).length).toBeGreaterThan(0);
  });

  it('names the flow on the trigger: Auto Flow with the pool, Manual with the two agents', () => {
    const auto = mount(<PromptOptionsMenu mode={mode('work')} model={model(FREE)} agents={agentsWith(AUTO)} />);
    expect(auto.querySelector('.bf-pmenu__flow')?.textContent).toBe('Auto Flow · Builderforce Free');
    cleanup?.();
    cleanup = undefined;
    const manual: AgentFlowPolicy = { mode: 'manual', disabled: [], executor: 'builderforce', reviewer: 'codex' };
    const el = mount(<PromptOptionsMenu mode={mode('work')} model={model(FREE)} agents={agentsWith(manual)} />);
    expect(el.querySelector('.bf-pmenu__flow')?.textContent).toBe('Manual · BuilderForce → Codex');
  });
});

describe('<AgentsPane> coordinator', () => {
  const coordinatorAgents = (value: string, onChange = vi.fn()): PromptOptionsAgents => ({
    signedIn: true,
    installed: [CLAUDE, CODEX, GEMINI],
    flow: { mode: 'auto', disabled: [] },
    onFlowChange: vi.fn(),
    coordinator: { value, onChange },
  });

  it('picking an installed agent sets the same local-agent persona value the run routes', () => {
    const onChange = vi.fn();
    const el = openMenu({ mode: mode('work'), model: model(PAID), agents: coordinatorAgents('default', onChange) });
    const section = el.querySelector('[data-section="coordinator"]')!;
    click(byText(section, '.bf-pmenu__item', 'Claude Code'));
    expect(onChange).toHaveBeenCalledWith('local-agent:claude-code');
    expect((byText(section, '.bf-pmenu__item', 'Gemini CLI') as HTMLButtonElement).disabled).toBe(true);
  });

  it('with an installed agent as coordinator the model list is hidden: it uses its own model', () => {
    const el = openMenu({ mode: mode('work'), model: model(PAID), agents: coordinatorAgents('local-agent:codex') });
    const section = el.querySelector('[data-section="coordinator"]')!;
    expect(section.textContent).toContain("Uses Codex's own model");
    expect(section.querySelector('[role="listbox"]')).toBeNull();
  });

  it('picking BuilderForce again returns to the Default Brain and brings the model list back', () => {
    const onChange = vi.fn();
    const el = openMenu({ mode: mode('work'), model: model(PAID), agents: coordinatorAgents('local-agent:codex', onChange) });
    click(byText(el.querySelector('[data-section="coordinator"]')!, '.bf-pmenu__item', 'BuilderForce'));
    expect(onChange).toHaveBeenCalledTimes(1);
    expect(typeof onChange.mock.calls[0]![0]).toBe('string');
    expect(onChange.mock.calls[0]![0]).not.toContain('local-agent:');
  });

  it('a remembered agent the host no longer lists stays selected and unavailable', () => {
    const el = openMenu({ mode: mode('work'), model: model(PAID), agents: coordinatorAgents('local-agent:gone') });
    const row = byText(el.querySelector('[data-section="coordinator"]')!, '.bf-pmenu__item', 'gone') as HTMLButtonElement;
    expect(row.disabled).toBe(true);
    expect(row.getAttribute('aria-checked')).toBe('true');
  });

  it('signed out, installed agents are still offered as alternative coordinators', () => {
    const el = openMenu({ mode: mode('work'), model: model(PAID), agents: { ...coordinatorAgents('default'), signedIn: false } });
    expect(byText(el.querySelector('[data-section="coordinator"]')!, '.bf-pmenu__item', 'Claude Code')).toBeTruthy();
    expect(el.textContent).toContain('Not signed in');
  });
});
