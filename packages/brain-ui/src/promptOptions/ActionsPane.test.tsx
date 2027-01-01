import { describe, expect, it, vi } from 'vitest';
import { createRoot, type Root } from 'react-dom/client';
import { act, type ReactElement } from 'react';
import { createComposerCommandRegistry } from '@seanhogg/builderforce-brain-embedded';
import { PromptOptionsMenu } from './PromptOptionsMenu';
import { ActionsPane } from './ActionsPane';
import { DEFAULT_PROMPT_OPTIONS_LABELS } from './types';

function mount(ui: ReactElement): { el: HTMLDivElement; unmount: () => void } {
  const el = document.createElement('div');
  document.body.appendChild(el);
  let root: Root;
  act(() => {
    root = createRoot(el);
    root.render(ui);
  });
  return {
    el,
    unmount: () => {
      act(() => { root.unmount(); });
      el.remove();
    },
  };
}

const registry = createComposerCommandRegistry(
  [
    {
      id: 'starter-kit',
      syntax: '/starter-kit <kit> [--with <extra,...>]',
      args: [{ name: 'kit', required: true, choices: [{ value: 'react-node' }] }],
      example: '/starter-kit react-node --with postgres',
    },
    {
      id: 'launch',
      syntax: '/launch [environment]',
      args: [],
      example: '/launch',
      availability: { ok: false, reason: 'Only in the VS Code extension' },
    },
  ],
  { describe: (id) => `About ${id}` },
);

const tabNamed = (el: HTMLElement, name: string) =>
  Array.from(el.querySelectorAll('[role="tab"]')).find((node) => node.textContent === name) as HTMLButtonElement | undefined;

describe('<PromptOptionsMenu> Actions tab', () => {
  it('omits the Actions tab when there are no commands or menu actions', () => {
    const { el, unmount } = mount(<PromptOptionsMenu effort="balanced" onEffortChange={() => {}} />);
    act(() => { (el.querySelector('.bf-pmenu__trigger') as HTMLButtonElement).click(); });
    expect(tabNamed(el, 'Actions')).toBeUndefined();
    unmount();
  });

  it('runs host actions even before the slash command registry arrives', () => {
    const copy = vi.fn();
    const diagnose = vi.fn();
    const { el, unmount } = mount(<PromptOptionsMenu menuActions={[
      { id: 'copy', label: 'Copy chat diagnostics', disabled: true, onChoose: copy },
      { id: 'diagnose', label: 'Run connection diagnostics', onChoose: diagnose },
    ]} />);
    act(() => { el.querySelector<HTMLButtonElement>('.bf-pmenu__trigger')!.click(); });
    const [copyButton, diagnoseButton] = el.querySelectorAll<HTMLButtonElement>('.bf-pmenu__item');
    expect(copyButton.disabled).toBe(true);
    act(() => { copyButton.click(); diagnoseButton.click(); });
    expect(copy).not.toHaveBeenCalled();
    expect(diagnose).toHaveBeenCalledOnce();
    expect(el.querySelector('[role="tablist"]')).toBeNull();
    unmount();
  });

  it('renders every registry entry and reports the chosen id', () => {
    const onChoose = vi.fn();
    const { el, unmount } = mount(<PromptOptionsMenu commands={{ help: registry.help(), onChoose }} />);
    act(() => { (el.querySelector('.bf-pmenu__trigger') as HTMLButtonElement).click(); });
    expect(tabNamed(el, 'Actions')).toBeTruthy();
    expect(el.textContent).toContain('/help [command]');
    expect(el.textContent).toContain('/starter-kit <kit> [--with <extra,...>]');
    expect(el.textContent).toContain('About starter-kit');
    expect(el.textContent).toContain('/starter-kit react-node --with postgres');

    const kit = Array.from(el.querySelectorAll('.bf-pmenu__item')).find((node) => node.textContent?.includes('/starter-kit <kit>')) as HTMLButtonElement;
    act(() => { kit.click(); });
    expect(onChoose).toHaveBeenCalledWith('starter-kit');
    // Choosing closes the menu.
    expect(el.querySelector('[role="tablist"]')).toBeNull();
    unmount();
  });

  it('shows an unavailable entry disabled with its reason, never hidden', () => {
    const onChoose = vi.fn();
    const { el, unmount } = mount(<ActionsPane commands={{ help: registry.help(), onChoose }} labels={DEFAULT_PROMPT_OPTIONS_LABELS} />);
    const launch = Array.from(el.querySelectorAll('.bf-pmenu__item')).find((node) => node.textContent?.includes('/launch')) as HTMLButtonElement;
    expect(launch.disabled).toBe(true);
    expect(launch.textContent).toContain('Only in the VS Code extension');
    expect(launch.textContent).toContain('Unavailable');
    act(() => { launch.click(); });
    expect(onChoose).not.toHaveBeenCalled();
    unmount();
  });

  it('answers an unknown command with "no such command" and the full list', () => {
    const { el, unmount } = mount(
      <ActionsPane commands={{ help: registry.helpForUnknown('deploy'), onChoose: () => {} }} labels={DEFAULT_PROMPT_OPTIONS_LABELS} />,
    );
    expect(el.querySelector('[role="status"]')?.textContent).toBe('No such command: /deploy');
    expect(el.querySelectorAll('.bf-pmenu__item')).toHaveLength(3);
    unmount();
  });

  it('regression: /help starter-kit lists every kit and every --with extra', () => {
    const kits = createComposerCommandRegistry(
      [
        {
          id: 'starter-kit',
          syntax: '/starter-kit <kit> [--with <extra,...>]',
          args: [{ name: 'kit', required: true, choices: [{ value: 'react-node' }, { value: 'angular-node', label: 'Angular + Node' }, { value: 'vue-node' }] }],
          flags: [{ name: 'with', multiple: true, choices: [{ value: 'postgres' }, { value: 'redis' }] }],
          example: '/starter-kit react-node --with postgres',
        },
      ],
      { describe: (id) => `About ${id}` },
    );
    const { el, unmount } = mount(
      <ActionsPane commands={{ help: kits.help('starter-kit'), onChoose: () => {} }} labels={DEFAULT_PROMPT_OPTIONS_LABELS} />,
    );
    const choices = el.querySelector('.bf-pmenu__choices') as HTMLElement;
    expect(choices.textContent).toContain('kit values:');
    expect(choices.textContent).toContain('--with values:');
    const values = Array.from(choices.querySelectorAll('code')).map((node) => node.textContent);
    expect(values).toEqual(['react-node', 'angular-node', 'vue-node', 'postgres', 'redis']);
    expect(choices.textContent).toContain('Angular + Node');
    unmount();
  });

  it('renders no values block for an entry without choices, nor in the full menu', () => {
    const none = createComposerCommandRegistry(
      [{ id: 'scan', syntax: '/scan', args: [], example: '/scan' }],
      { describe: (id) => `About ${id}` },
    );
    const focused = mount(<ActionsPane commands={{ help: none.help('scan'), onChoose: () => {} }} labels={DEFAULT_PROMPT_OPTIONS_LABELS} />);
    expect(focused.el.querySelector('.bf-pmenu__choices')).toBeNull();
    focused.unmount();
    const full = mount(<ActionsPane commands={{ help: registry.help(), onChoose: () => {} }} labels={DEFAULT_PROMPT_OPTIONS_LABELS} />);
    expect(full.el.querySelector('.bf-pmenu__choices')).toBeNull();
    full.unmount();
  });

  it('regression: a hidden value is accepted but not listed', () => {
    const assign = createComposerCommandRegistry(
      [{ id: 'assign', syntax: '/assign <agent>', args: [{ name: 'agent', required: true, choices: [{ value: 'Ada' }, { value: 'w-1', hidden: true }] }], example: '/assign Ada' }],
      { describe: (id) => `About ${id}` },
    );
    const { el, unmount } = mount(<ActionsPane commands={{ help: assign.help('assign'), onChoose: () => {} }} labels={DEFAULT_PROMPT_OPTIONS_LABELS} />);
    expect(Array.from(el.querySelectorAll('.bf-pmenu__choices code')).map((node) => node.textContent)).toEqual(['Ada']);
    unmount();
  });

  it('shows the open note for an open argument', () => {
    const open = createComposerCommandRegistry(
      [{ id: 'run', syntax: '/run [target]', args: [{ name: 'target', required: false, open: true, choices: [{ value: 'dev' }] }], example: '/run dev' }],
      { describe: (id) => `About ${id}` },
    );
    const { el, unmount } = mount(<ActionsPane commands={{ help: open.help('run'), onChoose: () => {} }} labels={DEFAULT_PROMPT_OPTIONS_LABELS} />);
    expect(el.querySelector('.bf-pmenu__choices')?.textContent).toContain('or another value');
    unmount();
  });

  it('regression: an open argument with an openHint shows that hint, not the generic note', () => {
    const open = createComposerCommandRegistry(
      [{ id: 'run', syntax: '/run [target]', args: [{ name: 'target', required: false, open: true, openHint: 'commandOpenPath', choices: [{ value: 'dev' }] }], example: '/run dev' }],
      { describe: (id) => `About ${id}` },
    );
    const { el, unmount } = mount(<ActionsPane commands={{ help: open.help('run'), onChoose: () => {} }} labels={DEFAULT_PROMPT_OPTIONS_LABELS} />);
    const text = el.querySelector('.bf-pmenu__choices')?.textContent;
    expect(text).toContain('or a file or folder path');
    expect(text).not.toContain('or another value');
    unmount();
  });

  it('an unknown openHint falls back to the generic note', () => {
    const open = createComposerCommandRegistry(
      [{ id: 'run', syntax: '/run [target]', args: [{ name: 'target', required: false, open: true, openHint: 'nope', choices: [{ value: 'dev' }] }], example: '/run dev' }],
      { describe: (id) => `About ${id}` },
    );
    const { el, unmount } = mount(<ActionsPane commands={{ help: open.help('run'), onChoose: () => {} }} labels={DEFAULT_PROMPT_OPTIONS_LABELS} />);
    expect(el.querySelector('.bf-pmenu__choices')?.textContent).toContain('or another value');
    unmount();
  });

  it('states when no command is registered', () => {
    const { el, unmount } = mount(<ActionsPane commands={{ help: { entries: [] }, onChoose: () => {} }} labels={DEFAULT_PROMPT_OPTIONS_LABELS} />);
    expect(el.textContent).toContain('No commands are available here');
    unmount();
  });
});
