// @vitest-environment jsdom
import { cleanup, fireEvent, render, renderHook, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { SlideOutPanel } from '@/components/SlideOutPanel';
import { ModalOverlay } from '@/components/ui/ModalOverlay';
import { pushEscapeLayer, useEscapeLayer } from './escapeLayers';

afterEach(cleanup);

const escape = () => fireEvent.keyDown(window, { key: 'Escape' });

describe('escape layers', () => {
  it('gives Escape to the innermost of nested layers only', () => {
    const outer = vi.fn();
    const inner = vi.fn();
    renderHook(() => useEscapeLayer(true, outer));
    renderHook(() => useEscapeLayer(true, inner));
    escape();
    expect(inner).toHaveBeenCalledTimes(1);
    expect(outer).not.toHaveBeenCalled();
  });

  it('peels one layer per press: when the inner closes, the next Escape reaches the outer', () => {
    const outer = vi.fn();
    const inner = vi.fn();
    renderHook(() => useEscapeLayer(true, outer));
    const innerHook = renderHook(() => useEscapeLayer(true, inner));
    escape();
    innerHook.unmount();
    escape();
    expect(inner).toHaveBeenCalledTimes(1);
    expect(outer).toHaveBeenCalledTimes(1);
  });

  it('ignores a layer that is not active and any key but Escape', () => {
    const closed = vi.fn();
    renderHook(() => useEscapeLayer(false, closed));
    escape();
    fireEvent.keyDown(window, { key: 'Enter' });
    expect(closed).not.toHaveBeenCalled();
  });

  it('does not re-enter the stack when the handler identity changes', () => {
    const outer = vi.fn();
    const inner = vi.fn();
    const first = renderHook(({ fn }) => useEscapeLayer(true, fn), { initialProps: { fn: outer } });
    renderHook(() => useEscapeLayer(true, inner));
    const replacement = vi.fn();
    first.rerender({ fn: replacement });
    escape();
    expect(inner).toHaveBeenCalledTimes(1);
    expect(replacement).not.toHaveBeenCalled();
  });

  it('leaves an Escape a control already handled alone', () => {
    const close = vi.fn();
    const pop = pushEscapeLayer(close);
    const event = new KeyboardEvent('keydown', { key: 'Escape', cancelable: true });
    event.preventDefault();
    window.dispatchEvent(event);
    pop();
    expect(close).not.toHaveBeenCalled();
  });

  it('regression: Escape on a confirm modal over a panel closes only the modal', () => {
    const closePanel = vi.fn();
    const dismissModal = vi.fn();
    render(
      <>
        <SlideOutPanel open onClose={closePanel} title="Panel">body</SlideOutPanel>
        <ModalOverlay open onDismiss={dismissModal} label="Confirm"><div>sure?</div></ModalOverlay>
      </>,
    );
    expect(screen.getAllByRole('dialog').length).toBeGreaterThan(0);
    escape();
    expect(dismissModal).toHaveBeenCalledTimes(1);
    expect(closePanel).not.toHaveBeenCalled();
  });
});
