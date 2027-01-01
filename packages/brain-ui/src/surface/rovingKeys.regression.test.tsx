import { act, type ReactElement } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { Segment } from '../promptOptions/Segment';
import { SurfaceTabs } from './SurfaceTabs';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

/** The tab strip and the radio group ask the design system's one key model (`nextIconBarIndex`) where a key leads. */
let root: Root;
let host: HTMLDivElement;

function mount(ui: ReactElement) {
  host = document.createElement('div');
  document.body.append(host);
  act(() => { root = createRoot(host); root.render(ui); });
}
afterEach(() => { act(() => root.unmount()); host.remove(); });

/** Presses `key` on `on`, and says whether the control took the key. */
function press(on: Element, key: string): boolean {
  const event = new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true });
  act(() => { on.dispatchEvent(event); });
  return event.defaultPrevented;
}

const TABS = ['a', 'b', 'c'].map((id) => ({ id, label: id.toUpperCase(), content: id }));

describe('<SurfaceTabs> keys', () => {
  function strip(activeId: string) {
    const onSelect = vi.fn();
    mount(<SurfaceTabs tabs={TABS} activeId={activeId} onSelect={onSelect} label="Views" idPrefix="x" />);
    return { onSelect, tabs: [...host.querySelectorAll('[role="tab"]')] };
  }

  it('regression: Left and Right wrap, Home and End jump, and selection follows focus', () => {
    const { onSelect, tabs } = strip('a');
    for (const [key, to] of [['ArrowLeft', 2], ['ArrowRight', 1], ['End', 2], ['Home', 0]] as const) {
      expect(press(tabs[0]!, key)).toBe(true);
      expect(onSelect).toHaveBeenLastCalledWith(TABS[to]!.id);
      expect(document.activeElement).toBe(tabs[to]);
    }
  });

  it('regression: Up and Down stay with the page', () => {
    const { onSelect, tabs } = strip('a');
    expect([press(tabs[0]!, 'ArrowUp'), press(tabs[0]!, 'ArrowDown')]).toEqual([false, false]);
    expect(onSelect).not.toHaveBeenCalled();
  });

  it('regression: an unknown active id moves from the first tab, the one on show', () => {
    const { onSelect, tabs } = strip('gone');
    press(tabs[0]!, 'ArrowRight');
    expect(onSelect).toHaveBeenLastCalledWith('b');
  });

  it('regression: each tab is an icon, and only the one on show draws its text', () => {
    const icons = ['message', 'zap', 'settings'];
    mount(
      <SurfaceTabs tabs={TABS.map((tab, i) => ({ ...tab, icon: icons[i]!, ...(i === 1 ? { badge: '2' } : {}) }))}
        activeId="a" onSelect={vi.fn()} label="Views" idPrefix="x" />,
    );
    const tabs = [...host.querySelectorAll<HTMLElement>('[role="tab"]')];
    expect(tabs.every((tab) => tab.querySelector('svg'))).toBe(true);
    expect(tabs.map((tab) => tab.hasAttribute('data-shown'))).toEqual([true, false, false]);
    // The text stays in the page and in the tooltip, and a badge adds nothing to the name.
    expect(tabs.map((tab) => [tab.title, tab.querySelector('.bf-iconbar__label')?.textContent])).toEqual([['A', 'A'], ['B', 'B'], ['C', 'C']]);
    expect(tabs[1]!.querySelector('[aria-hidden="true"]:not(svg)')?.textContent).toBe('2');
    expect(host.querySelector('[role="tabpanel"]')?.getAttribute('aria-labelledby')).toBe(tabs[0]!.id);
  });
});

describe('useRovingRadioGroup keys', () => {
  it('regression: all four arrows move focus and wrap, and moving chooses nothing', () => {
    const onChange = vi.fn();
    mount(<Segment label="Mode" value="a" onChange={onChange} choices={TABS.map(({ id, label }) => ({ value: id, label }))} />);
    const radios = [...host.querySelectorAll<HTMLElement>('[role="radio"]')];
    for (const [key, to] of [['ArrowRight', 1], ['ArrowDown', 1], ['ArrowLeft', 2], ['ArrowUp', 2], ['End', 2], ['Home', 0]] as const) {
      radios[0]!.focus();
      expect(press(radios[0]!, key)).toBe(true);
      expect(document.activeElement).toBe(radios[to]);
    }
    expect(onChange).not.toHaveBeenCalled();
  });
});
