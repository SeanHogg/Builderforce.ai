import { describe, expect, it, vi } from 'vitest';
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
const byLabel = (el: HTMLElement, text: string) => items(el).find((b) => b.textContent?.includes(text));

describe('PersonaPicker local agents', () => {
  it('renders a Local agents group with one row per agent', () => {
    const { el, unmount } = mount(
      <PersonaPicker value={DEFAULT_PERSONA} onChange={() => {}} modalities={[]} agents={[]} localAgents={LOCAL} />,
    );
    open(el);
    expect(el.textContent).toContain('Local agents');
    expect(byLabel(el, 'Claude Code')).toBeTruthy();
    expect(byLabel(el, 'Codex')).toBeTruthy();
    unmount();
  });

  it('disables an unavailable agent and explains why', () => {
    const { el, unmount } = mount(
      <PersonaPicker value={DEFAULT_PERSONA} onChange={() => {}} modalities={[]} agents={[]} localAgents={LOCAL} />,
    );
    open(el);
    expect(byLabel(el, 'Codex')!.disabled).toBe(true);
    expect(byLabel(el, 'Codex')!.textContent).toContain('Not installed');
    expect(byLabel(el, 'Claude Code')!.disabled).toBe(false);
    unmount();
  });

  it('picking an agent calls onChange with the local-agent choice', () => {
    const onChange = vi.fn();
    const { el, unmount } = mount(
      <PersonaPicker value={DEFAULT_PERSONA} onChange={onChange} modalities={[]} agents={[]} localAgents={LOCAL} />,
    );
    open(el);
    act(() => { byLabel(el, 'Claude Code')!.click(); });
    expect(onChange).toHaveBeenCalledWith(localAgentPersonaChoice('claude-code'));
    unmount();
  });

  it('the Manage item calls onManageLocalAgents and is absent without it', () => {
    const onManage = vi.fn();
    const first = mount(
      <PersonaPicker value={DEFAULT_PERSONA} onChange={() => {}} modalities={[]} agents={[]} localAgents={LOCAL} onManageLocalAgents={onManage} />,
    );
    open(first.el);
    act(() => { byLabel(first.el, 'Manage local agents')!.click(); });
    expect(onManage).toHaveBeenCalledTimes(1);
    first.unmount();

    const second = mount(
      <PersonaPicker value={DEFAULT_PERSONA} onChange={() => {}} modalities={[]} agents={[]} localAgents={LOCAL} />,
    );
    open(second.el);
    expect(byLabel(second.el, 'Manage local agents')).toBeUndefined();
    second.unmount();
  });

  it('shows the selected local agent on the pill and marks the picker active', () => {
    const { el, unmount } = mount(
      <PersonaPicker value={localAgentPersonaChoice('claude-code')} onChange={() => {}} modalities={[]} agents={[]} localAgents={LOCAL} quietAt={DEFAULT_PERSONA} />,
    );
    expect(el.querySelector('.bf-picker__name')!.textContent).toBe('Claude Code');
    expect(el.querySelector('.bf-picker.is-active')).toBeTruthy();
    unmount();
  });

  it('does not hide the quiet picker when local agents exist', () => {
    const { el, unmount } = mount(
      <PersonaPicker value={DEFAULT_PERSONA} onChange={() => {}} modalities={[]} agents={[]} localAgents={LOCAL} quietAt={DEFAULT_PERSONA} />,
    );
    expect(el.querySelector('.bf-picker')).toBeTruthy();
    unmount();
  });

  it('the Re-detect item calls onRefreshLocalAgents and is absent without it', () => {
    const onRefresh = vi.fn();
    const first = mount(
      <PersonaPicker value={DEFAULT_PERSONA} onChange={() => {}} modalities={[]} agents={[]} localAgents={LOCAL} onRefreshLocalAgents={onRefresh} />,
    );
    open(first.el);
    act(() => { byLabel(first.el, 'Re-detect agents')!.click(); });
    expect(onRefresh).toHaveBeenCalledTimes(1);
    first.unmount();

    const second = mount(
      <PersonaPicker value={DEFAULT_PERSONA} onChange={() => {}} modalities={[]} agents={[]} localAgents={LOCAL} />,
    );
    open(second.el);
    expect(byLabel(second.el, 'Re-detect agents')).toBeUndefined();
    second.unmount();
  });

  it('regression: a remembered local agent the host no longer lists stays selected, shown unavailable, not "Default Brain"', () => {
    const { el, unmount } = mount(
      <PersonaPicker value={localAgentPersonaChoice('gone-agent')} onChange={() => {}} modalities={[]} agents={[]} localAgents={LOCAL} quietAt={DEFAULT_PERSONA} />,
    );
    expect(el.querySelector('.bf-picker__name')!.textContent).toBe('gone-agent');
    open(el);
    const row = byLabel(el, 'gone-agent')!;
    expect(row.disabled).toBe(true);
    expect(row.textContent).toContain('Not installed');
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
