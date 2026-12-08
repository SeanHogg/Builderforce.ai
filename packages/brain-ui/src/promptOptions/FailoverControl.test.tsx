import { afterEach, describe, expect, it, vi } from 'vitest';
import { act, type ReactElement } from 'react';
import { createRoot, type Root } from 'react-dom/client';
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
});
