import { afterEach, describe, expect, it, vi } from 'vitest';
import { act, type ReactElement } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { MAX_FAILOVER_MODELS } from '@seanhogg/builderforce-brain-embedded';
import { ByoAccountOrder } from './ByoAccountOrder';
import { FailoverControl } from './FailoverControl';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

let cleanup: (() => void) | undefined;
afterEach(() => { cleanup?.(); cleanup = undefined; });

function mount(ui: ReactElement): HTMLDivElement {
  const el = document.createElement('div');
  document.body.appendChild(el);
  let root: Root;
  act(() => { root = createRoot(el); root.render(ui); });
  cleanup = () => { act(() => root.unmount()); el.remove(); };
  return el;
}

const candidates = [{ id: 'or/a', label: 'A' }, { id: 'or/b', label: 'B' }, { id: 'or/c', label: 'C' }];

describe('FailoverControl', () => {
  it('shows only the switch (off) when no specific model is picked', () => {
    const el = mount(<FailoverControl failover={{ settings: { autoSelectOnFailover: false, failoverModels: [] }, onChange: vi.fn() }} candidates={candidates} />);
    expect(el.querySelector('input[type=checkbox]')).not.toBeNull();
    expect(el.querySelector('ol')).toBeNull();
    expect(el.querySelector('select')).toBeNull();
  });

  it('toggles the switch through onChange', () => {
    const onChange = vi.fn();
    const el = mount(<FailoverControl failover={{ settings: { autoSelectOnFailover: false, failoverModels: [] }, onChange }} candidates={candidates} />);
    act(() => { (el.querySelector('input[type=checkbox]') as HTMLInputElement).click(); });
    expect(onChange).toHaveBeenCalledWith({ autoSelectOnFailover: true, failoverModels: [] });
  });

  it('orders the list: move down and remove; the picked model is not addable', () => {
    const onChange = vi.fn();
    const el = mount(<FailoverControl pickedModel="or/a" failover={{ settings: { autoSelectOnFailover: true, failoverModels: ['or/b', 'or/c'] }, onChange }} candidates={candidates} />);
    const items = el.querySelectorAll('li');
    expect(items).toHaveLength(2);
    act(() => { (items[0]!.querySelector('button[aria-label="Move down"]') as HTMLButtonElement).click(); });
    expect(onChange).toHaveBeenLastCalledWith({ autoSelectOnFailover: true, failoverModels: ['or/c', 'or/b'] });
    act(() => { (items[1]!.querySelector('button[aria-label="Remove"]') as HTMLButtonElement).click(); });
    expect(onChange).toHaveBeenLastCalledWith({ autoSelectOnFailover: true, failoverModels: ['or/b'] });
    expect(el.querySelector('select')).toBeNull();
  });

  it('regression: the list stops growing at MAX_FAILOVER_MODELS - the add control is disabled and a hint is shown', () => {
    const onChange = vi.fn();
    const full = Array.from({ length: MAX_FAILOVER_MODELS }, (_, i) => `or/m${i}`);
    const el = mount(<FailoverControl pickedModel="or/a" failover={{ settings: { autoSelectOnFailover: true, failoverModels: full }, onChange }} candidates={[...candidates, { id: 'or/extra', label: 'Extra' }]} />);
    const select = el.querySelector('select') as HTMLSelectElement;
    expect(select.disabled).toBe(true);
    expect(el.querySelector('[role=status]')?.textContent).toContain('full');
    act(() => { select.value = 'or/extra'; select.dispatchEvent(new Event('change', { bubbles: true })); });
    expect(onChange).not.toHaveBeenCalled();
  });

  it('below the limit the add control is enabled and there is no hint', () => {
    const el = mount(<FailoverControl pickedModel="or/a" failover={{ settings: { autoSelectOnFailover: true, failoverModels: ['or/b'] }, onChange: vi.fn() }} candidates={candidates} />);
    expect((el.querySelector('select') as HTMLSelectElement).disabled).toBe(false);
    expect(el.querySelector('[role=status]')).toBeNull();
  });

  it('shows the host\'s save error as an alert', () => {
    const el = mount(<FailoverControl failover={{ settings: { autoSelectOnFailover: false, failoverModels: [] }, onChange: vi.fn(), error: 'Could not save' }} candidates={candidates} />);
    expect(el.querySelector('[role=alert]')?.textContent).toBe('Could not save');
  });

  it('regression: `focus` puts the keyboard focus on the switch once and reports it', () => {
    const onFocused = vi.fn();
    const el = mount(<FailoverControl focus onFocused={onFocused} failover={{ settings: { autoSelectOnFailover: false, failoverModels: [] }, onChange: vi.fn() }} candidates={candidates} />);
    expect(document.activeElement).toBe(el.querySelector('input[type=checkbox]'));
    expect(onFocused).toHaveBeenCalledTimes(1);
  });

  it('without `focus` the switch is left alone', () => {
    mount(<FailoverControl failover={{ settings: { autoSelectOnFailover: false, failoverModels: [] }, onChange: vi.fn() }} candidates={candidates} />);
    expect(document.activeElement).toBe(document.body);
  });
});

it('keeps new providers out of a custom order until checked and can restore cloud defaults', () => {
  const onChange = vi.fn();
  const settings = { autoSelectOnFailover: true, failoverModels: [], byoVendors: ['xai', 'openai'] };
  const el = mount(<ByoAccountOrder vendors={['openai', 'xai', 'kimi-code']} failover={{ settings, onChange }} />);
  const boxes = el.querySelectorAll('input[type=checkbox]') as NodeListOf<HTMLInputElement>;
  expect(Array.from(boxes, (box) => box.checked)).toEqual([true, true, false]);
  act(() => boxes[2]!.click());
  expect(onChange).toHaveBeenLastCalledWith({ ...settings, byoVendors: ['xai', 'openai', 'kimi-code'] });
  act(() => el.querySelector<HTMLButtonElement>('[aria-label="Move down"]')!.click());
  expect(onChange).toHaveBeenLastCalledWith({ ...settings, byoVendors: ['openai', 'xai'] });
  act(() => boxes[0]!.click());
  expect(onChange).toHaveBeenLastCalledWith({ ...settings, byoVendors: ['openai'] });
  act(() => el.querySelector<HTMLButtonElement>('fieldset > button')!.click());
  expect(onChange).toHaveBeenLastCalledWith({ ...settings, byoVendors: [] });
});
