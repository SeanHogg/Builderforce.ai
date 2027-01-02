// @vitest-environment jsdom
import { describe, expect, it, vi } from 'vitest';
import { escapeLayerOver, pushEscapeLayer } from './escapeLayers';

const escape = () => {
  const event = new KeyboardEvent('keydown', { key: 'Escape', cancelable: true });
  window.dispatchEvent(event);
  return event;
};

describe('pushEscapeLayer', () => {
  it('regression: one Escape peels only the topmost layer, then the one under it', () => {
    const outer = vi.fn();
    const inner = vi.fn();
    const closeOuter = pushEscapeLayer(outer);
    const closeInner = pushEscapeLayer(inner);
    expect(escape().defaultPrevented).toBe(true);
    expect(inner).toHaveBeenCalledTimes(1);
    expect(outer).not.toHaveBeenCalled();
    closeInner();
    escape();
    expect(outer).toHaveBeenCalledTimes(1);
    closeOuter();
  });

  it('regression: an Escape a control already handled closes nothing, and an empty stack leaves the key alone', () => {
    const layer = vi.fn();
    const close = pushEscapeLayer(layer);
    const handled = new KeyboardEvent('keydown', { key: 'Escape', cancelable: true });
    handled.preventDefault();
    window.dispatchEvent(handled);
    expect(layer).not.toHaveBeenCalled();
    close();
    expect(escape().defaultPrevented).toBe(false);
  });

  it('regression: what covers the page goes first, then what is in hand, then a panel beside, whatever opened last', () => {
    const order: string[] = [];
    const over = pushEscapeLayer(() => { order.push('over'); over(); });
    expect(escapeLayerOver()).toBe(true);
    const mode = pushEscapeLayer(() => { order.push('mode'); mode(); }, 'mode');
    const beside = pushEscapeLayer(() => { order.push('beside'); beside(); }, 'beside');
    for (let press = 0; press < 4; press++) escape();
    expect(order).toEqual(['over', 'mode', 'beside']);
    expect(escapeLayerOver()).toBe(false);
    expect(escape().defaultPrevented).toBe(false);
  });

  it('regression: the page does its own Escape after what is in hand, and before a panel beside', () => {
    const order: string[] = [];
    const page = (event: KeyboardEvent) => { if (event.defaultPrevented) return; order.push('page'); event.preventDefault(); };
    window.addEventListener('keydown', page);
    const mode = pushEscapeLayer(() => { order.push('mode'); mode(); }, 'mode');
    const beside = pushEscapeLayer(() => { order.push('beside'); beside(); }, 'beside');
    escape();
    escape();
    window.removeEventListener('keydown', page);
    escape();
    expect(order).toEqual(['mode', 'page', 'beside']);
  });

  it('regression: a pop-up over a layer closes first, as it takes the key on the document', () => {
    const layer = vi.fn();
    const close = pushEscapeLayer(layer);
    const popup = (event: Event) => event.preventDefault();
    document.addEventListener('keydown', popup);
    const press = () => document.body.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }));
    press();
    expect(layer).not.toHaveBeenCalled();
    document.removeEventListener('keydown', popup);
    press();
    expect(layer).toHaveBeenCalledTimes(1);
    close();
  });
});
