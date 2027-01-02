// @vitest-environment jsdom
import { act, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { useRef } from 'react';
import { useMenuFocus } from './useMenuFocus';

beforeEach(() => { vi.useFakeTimers({ toFake: ['requestAnimationFrame', 'cancelAnimationFrame'] }); });
afterEach(() => { vi.useRealTimers(); });
const frames = (count: number) => act(() => { for (let i = 0; i < count; i += 1) vi.advanceTimersToNextFrame(); });

function Menu({ open, ready }: { open: boolean; ready: boolean }) {
  const layer = useRef<HTMLDivElement | null>(null), opener = useRef<HTMLButtonElement | null>(null);
  useMenuFocus(open, layer, opener, 'button');
  return <>
    <button type="button" ref={opener}>open</button>
    <input aria-label="elsewhere" />
    {open && <div ref={layer}>{ready && <button type="button">first</button>}</div>}
  </>;
}

it('regression: the keyboard goes to the first control when the menu has it, also some frames after it opened', () => {
  const { rerender } = render(<Menu open={false} ready={false} />);
  screen.getByText('open').focus();
  rerender(<Menu open ready={false} />);
  frames(3);
  expect(document.activeElement).toBe(screen.getByText('open'));
  rerender(<Menu open ready />);
  frames(1);
  expect(document.activeElement).toBe(screen.getByText('first'));
});

it('regression: a menu that is late does not take the keyboard from where the person has gone', () => {
  const { rerender } = render(<Menu open ready={false} />);
  frames(2);
  screen.getByLabelText('elsewhere').focus();
  rerender(<Menu open ready />);
  frames(40);
  expect(document.activeElement).toBe(screen.getByLabelText('elsewhere'));
  expect(vi.getTimerCount()).toBe(0);
});
