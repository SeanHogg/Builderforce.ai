import { afterEach, describe, expect, it, vi } from 'vitest';
import { act, type ReactElement } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import type { ChatModelSelection } from '@seanhogg/builderforce-brain-embedded';
import { DEFAULT_PROMPT_OPTIONS_LABELS } from './types';
import { ModelPane } from './ModelPane';
import { PromptOptionsMenu, type PromptOptionsAgents } from './PromptOptionsMenu';
import { catalogRow, fakeLocalModelStore } from '../localModels/testStore';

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

const flush = () => act(async () => { await new Promise((r) => setTimeout(r, 0)); });
const click = (el: Element | null | undefined) => act(() => { (el as HTMLElement).click(); });
const byText = (root: ParentNode, selector: string, text: string) =>
  [...root.querySelectorAll(selector)].find((node) => node.textContent?.includes(text));

const READY = 'local/bfi/bonsai-1.7b-q1_0';
const ABSENT = 'local/bfi/bonsai-8b-q1_0';
const DOWNLOADING = 'local/webllm/Qwen3-4B-q4f16_1-MLC';
const UNSUPPORTED = 'local/webllm/Hermes-3-Llama-3.1-8B-q4f16_1-MLC';

function storeWithEveryState() {
  return fakeLocalModelStore([
    catalogRow({ ref: READY, label: 'Bonsai 1.7B (1-bit)', state: 'ready', bytes: 248_302_272, contextTokens: 32_768 }),
    catalogRow({ ref: ABSENT, label: 'Bonsai 8B (1-bit)' }),
    catalogRow({ ref: DOWNLOADING, label: 'Qwen3 4B', runtime: 'webllm', tools: false, state: 'downloading', progress: 0.5 }),
    catalogRow({ ref: UNSUPPORTED, label: 'Hermes 3 Llama 3.1 8B', runtime: 'webllm', state: 'unsupported', reason: 'shader_f16_unavailable' }),
  ]);
}

/** Open the menu, then the Model line under BuilderForce, and let the on-device store answer. */
async function openModelLine(el: HTMLElement) {
  click(el.querySelector('.bf-pmenu__trigger'));
  click(el.querySelector('.bf-agents__lineBtn'));
  await flush();
}

async function openModelMenu(
  onChange: (s: ChatModelSelection) => void,
  canChoose: boolean,
  identityPending = false,
  selection: ChatModelSelection = { mode: 'auto' },
) {
  const fake = storeWithEveryState();
  const el = mount(
    <PromptOptionsMenu
      model={{
        selection,
        options: { byo: [], free: ['meta/llama'], plan: [], paid: [] },
        onChange,
        identity: { product: canChoose ? 'pro' : 'free', canChoose },
        localStore: fake.store,
        identityPending,
      }}
    />,
  );
  await openModelLine(el);
  return { el, fake };
}

describe('<PromptOptionsMenu> Model line', () => {
  it('regression: the list opens and closes under its line, which names the model in use', async () => {
    const { el } = await openModelMenu(vi.fn(), true);
    const button = el.querySelector('.bf-agents__lineBtn')!;
    expect(button.textContent).toContain('Builderforce PRO');
    expect(button.getAttribute('aria-expanded')).toBe('true');
    click(button);
    expect(button.getAttribute('aria-expanded')).toBe('false');
    expect(el.querySelector('[role="listbox"]')).toBeNull();
  });

  it('regression: a search that matches nothing says so', async () => {
    const { el } = await openModelMenu(vi.fn(), true);
    const search = el.querySelector<HTMLInputElement>('.bf-pmenu__search')!;
    act(() => {
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(search, 'zzz');
      search.dispatchEvent(new Event('input', { bubbles: true }));
    });
    expect(el.querySelector('.bf-pmenu__empty')?.textContent).toBe(DEFAULT_PROMPT_OPTIONS_LABELS.noModels);
  });
});

describe('<PromptOptionsMenu> Model line — on-device models', () => {
  it('regression: the signed-out empty state opens each local setup action', () => {
    const actions = { addApiKey: vi.fn(), useKimiLogin: vi.fn(), useLocalModel: vi.fn(), useInstalledAgent: vi.fn(), agentsSignIn: vi.fn() };
    const el = mount(<ModelPane model={{ selection: { mode: 'auto' }, options: { byo: [], free: [], plan: [], paid: [] },
      onChange: vi.fn(), signedOutActions: actions }} labels={DEFAULT_PROMPT_OPTIONS_LABELS}
      identity={{ product: 'free', canChoose: false }} tier="signedOut" onPicked={vi.fn()} />);
    for (const key of Object.keys(actions) as (keyof typeof actions)[]) {
      click(byText(el, 'button', DEFAULT_PROMPT_OPTIONS_LABELS[key]));
      expect(actions[key]).toHaveBeenCalledOnce();
    }
  });

  it('offers the on-device chip and renders every runnable store state, hiding what cannot run', async () => {
    const onChange = vi.fn();
    const { el } = await openModelMenu(onChange, true);
    const chip = byText(el, '.bf-pmenu__filter', 'On this device');
    expect(chip).toBeTruthy();
    click(chip);
    await flush();

    const rows = [...el.querySelectorAll('.bf-lmodel')];
    expect(rows.map((row) => row.getAttribute('data-state'))).toEqual(['ready', 'absent', 'downloading']);
    // regression: one byte format everywhere (2026-12-16) — 1,158,654,496 bytes read in 1024 steps.
    expect(byText(el, '.bf-lmodel__action', 'Download (1.1 GB')).toBeTruthy();
    expect(el.querySelector('[role="progressbar"]')?.getAttribute('aria-valuenow')).toBe('50');
    expect(byText(el, '.bf-lmodel__action', 'Cancel')).toBeTruthy();
    // A model this device cannot run is not offered at all (`localPickerView`).
    expect(byText(el, '.bf-lmodel__name', 'Hermes')).toBeFalsy();
    expect(el.querySelector('.bf-lmodels__notice')).toBeNull();
    expect(byText(el, '.bf-lmodel__badge', 'Tools')).toBeTruthy();
  });

  it('says why when no on-device model can run here', async () => {
    const fake = fakeLocalModelStore([
      catalogRow({ ref: UNSUPPORTED, label: 'Hermes 3 Llama 3.1 8B', runtime: 'webllm', state: 'unsupported', reason: 'shader_f16_unavailable' }),
    ]);
    const el = mount(
      <PromptOptionsMenu
        model={{
          selection: { mode: 'auto' },
          options: { byo: [], free: ['meta/llama'], plan: [], paid: [] },
          onChange: vi.fn(),
          identity: { product: 'pro', canChoose: true },
          localStore: fake.store,
        }}
      />,
    );
    await openModelLine(el);
    click(byText(el, '.bf-pmenu__filter', 'On this device'));
    await flush();
    expect(el.querySelectorAll('.bf-lmodel').length).toBe(0);
    expect(el.querySelector('.bf-lmodels__notice')?.textContent).toContain('16-bit');
  });

  it('pins a ready model through the SAME onChange a cloud model uses', async () => {
    const onChange = vi.fn();
    const { el } = await openModelMenu(onChange, true);
    click(byText(el, '.bf-pmenu__filter', 'On this device'));
    await flush();
    click(el.querySelector('.bf-lmodel[data-state="ready"] .bf-lmodel__main'));
    expect(onChange).toHaveBeenCalledWith({ mode: 'model', model: READY });
  });

  it('lists a downloaded model under All as an ordinary row', async () => {
    const { el } = await openModelMenu(vi.fn(), true);
    expect(byText(el, '.bf-pmenu__option', 'Bonsai 1.7B (1-bit)')).toBeTruthy();
    expect(byText(el, '.bf-pmenu__option', 'Bonsai 8B (1-bit)')).toBeFalsy();
  });

  it('starts a download from the row and removes a ready model from its overflow', async () => {
    const { el, fake } = await openModelMenu(vi.fn(), true);
    click(byText(el, '.bf-pmenu__filter', 'On this device'));
    await flush();
    click(byText(el, '.bf-lmodel__action', 'Download'));
    await flush();
    expect(el.querySelector(`.bf-lmodel[data-state="downloading"] .bf-lmodel__name`)?.textContent).toContain('Bonsai');
    act(() => fake.finish(ABSENT));
    await flush();

    click(el.querySelector('.bf-lmodel[data-state="ready"] .bf-lmodel__kebab'));
    click(byText(el, '.bf-lmodel__action', 'Remove'));
    await flush();
    expect(el.querySelectorAll('.bf-lmodel[data-state="ready"]').length).toBe(1);
  });

  it('still offers on-device models to a viewer who may not pin a catalog model', async () => {
    const onChange = vi.fn();
    const { el } = await openModelMenu(onChange, false);
    expect(el.querySelector('.bf-pmenu__search')).toBeNull();
    click(el.querySelector('.bf-lmodel[data-state="ready"] .bf-lmodel__main'));
    expect(onChange).toHaveBeenCalledWith({ mode: 'model', model: READY });
  });

  it('offers a locked viewer the way back to Auto once an on-device model is pinned', async () => {
    const unpinned = await openModelMenu(vi.fn(), false);
    // The Builderforce pool row is always listed now (the Agents tab groups the list), and it is the selected one.
    expect(unpinned.el.querySelector('.bf-pmenu__option[aria-selected="true"]')?.textContent).toContain('Builderforce Free');
    cleanup?.();
    cleanup = undefined;

    const onChange = vi.fn();
    const { el } = await openModelMenu(onChange, false, false, { mode: 'model', model: READY });
    const auto = [...el.querySelectorAll('.bf-pmenu__option')].find((node) => node.getAttribute('aria-selected') === 'false'
      && node.querySelector('.bf-pmenu__optTag')?.textContent === 'Auto');
    expect(auto).toBeTruthy();
    click(auto);
    expect(onChange).toHaveBeenCalledWith({ mode: 'auto' });
  });

  it('does not claim the plan forbids choosing while entitlement is still unknown', async () => {
    const locked = await openModelMenu(vi.fn(), false);
    // The locked row replaces the old sentence: the pool catalogue needs PRO.
    expect(locked.el.textContent).toContain('Pin a pool model');
    cleanup?.();
    cleanup = undefined;
    const pending = await openModelMenu(vi.fn(), false, true);
    expect(pending.el.textContent).not.toContain('Pin a pool model');
    // Every runnable row; the unsupported one is hidden (`localPickerView`).
    expect(pending.el.querySelectorAll('.bf-lmodel').length).toBe(3);
  });
});

describe('<PromptOptionsMenu> open request with a section', () => {
  const failover = { settings: { autoSelectOnFailover: false, failoverModels: [] }, onChange: vi.fn() };
  const menu = (openOn?: { tab: 'agents'; token: number; section?: 'failover' | 'coordinator' }, agents?: PromptOptionsAgents) => (
    <PromptOptionsMenu
      {...(agents ? { agents } : {})}
      model={{ selection: { mode: 'auto' }, options: { byo: [], free: ['meta/llama'], plan: [], paid: [] }, onChange: vi.fn(), identity: { product: 'pro', canChoose: true }, failover }}
      {...(openOn ? { openOn } : {})}
    />
  );
  // The menu answers only a token NEWER than the one it mounted with, so the request arrives on a re-render.
  const request = (section?: 'failover' | 'coordinator', agents?: PromptOptionsAgents) => {
    const el = document.createElement('div');
    document.body.appendChild(el);
    const root = createRoot(el);
    act(() => root.render(menu({ tab: 'agents', token: 1 }, agents)));
    act(() => root.render(menu({ tab: 'agents', token: 2, ...(section ? { section } : {}) }, agents)));
    cleanup = () => { act(() => root.unmount()); el.remove(); };
    return el;
  };

  it('regression: a failover-section request opens the Agents tab and focuses the failover switch', async () => {
    const el = request('failover');
    await flush();
    expect(el.querySelector('input[role=switch]')).not.toBeNull();
    expect(document.activeElement).toBe(el.querySelector('input[role=switch]'));
  });

  it('regression: a coordinator-section request opens the Model line and focuses it', async () => {
    const el = request('coordinator');
    await flush();
    const button = el.querySelector('.bf-agents__lineBtn')!;
    expect(button.getAttribute('aria-expanded')).toBe('true');
    expect(document.activeElement).toBe(button);
  });

  it('regression: while an installed agent leads there is no Model line, so the list takes the focus', async () => {
    const el = request('coordinator', { signedIn: true, coordinator: { value: 'local-agent:codex', onChange: vi.fn() } });
    await flush();
    expect(el.querySelector('.bf-agents__lineBtn')).toBeNull();
    expect(document.activeElement).toBe(el.querySelector('[data-section="coordinator"]'));
  });

  it('a plain agents-tab request opens the tab without stealing the focus', async () => {
    const el = request();
    await flush();
    const list = el.querySelector('[data-section="coordinator"]')!;
    expect(el.querySelector('.bf-agents__lineBtn')?.getAttribute('aria-expanded')).toBe('false');
    expect(list.contains(document.activeElement)).toBe(false);
  });
});
