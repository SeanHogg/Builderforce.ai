import { describe, expect, it } from 'vitest';
import { createRoot, type Root } from 'react-dom/client';
import { act, type ReactElement } from 'react';
import { DEFAULT_PERSONA, localAgentPersonaChoice, type LocalAgentOption } from '@seanhogg/builderforce-brain-embedded';
import { PersonaPicker } from './PersonaPicker';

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

const LOCAL: LocalAgentOption[] = [
  { id: 'claude-code', label: 'Claude Code', available: true },
  { id: 'codex', label: 'Codex', available: false },
];

function open(el: HTMLElement): void {
  act(() => { el.querySelector<HTMLButtonElement>('.bf-picker__btn')!.click(); });
}

const items = (el: HTMLElement) => Array.from(el.querySelectorAll<HTMLButtonElement>('.bf-pmenu__item'));

describe('PersonaPicker local agents', () => {
  it('regression: the Local agents group moved to the Agents tab, so the picker lists no installed agent', () => {
    const { el, unmount } = mount(
      <PersonaPicker value={DEFAULT_PERSONA} onChange={() => {}} modalities={[{ id: 'voice', label: 'Voice' }]} agents={[]} localAgents={LOCAL} />,
    );
    open(el);
    expect(el.textContent).not.toContain('Local agents');
    expect(el.textContent).not.toContain('Claude Code');
    expect(el.textContent).not.toContain('Manage local agents');
    expect(el.textContent).not.toContain('Re-detect agents');
    expect(items(el)).toHaveLength(2);
    unmount();
  });

  it('shows the selected local agent on the pill and marks the picker active', () => {
    const { el, unmount } = mount(
      <PersonaPicker value={localAgentPersonaChoice('claude-code')} onChange={() => {}} modalities={[]} agents={[]} localAgents={LOCAL} quietAt={DEFAULT_PERSONA} />,
    );
    expect(el.querySelector('.bf-picker__name')!.textContent).toBe('Claude Code');
    expect(el.querySelector('.bf-picker.is-active')).toBeTruthy();
    unmount();
  });

  it('regression: installed agents alone no longer keep the quiet picker visible (they are chosen in the Agents tab)', () => {
    const { el, unmount } = mount(
      <PersonaPicker value={DEFAULT_PERSONA} onChange={() => {}} modalities={[]} agents={[]} localAgents={LOCAL} quietAt={DEFAULT_PERSONA} />,
    );
    expect(el.querySelector('.bf-picker')).toBeNull();
    unmount();
  });

  it('regression: a remembered local agent the host no longer lists stays on the pill by id, not "Default Brain"', () => {
    const { el, unmount } = mount(
      <PersonaPicker value={localAgentPersonaChoice('gone-agent')} onChange={() => {}} modalities={[]} agents={[]} localAgents={LOCAL} quietAt={DEFAULT_PERSONA} />,
    );
    expect(el.querySelector('.bf-picker__name')!.textContent).toBe('gone-agent');
    unmount();
  });

  it('regression: no local agents leaves the picker exactly as before (quietAt still hides, no group)', () => {
    const quiet = mount(
      <PersonaPicker value={DEFAULT_PERSONA} onChange={() => {}} modalities={[]} agents={[]} quietAt={DEFAULT_PERSONA} />,
    );
    expect(quiet.el.querySelector('.bf-picker')).toBeNull();
    quiet.unmount();

    const shown = mount(
      <PersonaPicker value={DEFAULT_PERSONA} onChange={() => {}} modalities={[{ id: 'voice', label: 'Voice' }]} agents={[]} />,
    );
    open(shown.el);
    expect(shown.el.textContent).not.toContain('Local agents');
    expect(items(shown.el)).toHaveLength(2);
    shown.unmount();
  });
});
