// @vitest-environment jsdom
import { describe, expect, it, vi } from 'vitest';
import { pushEscapeLayer } from './escapeLayers';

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
});
