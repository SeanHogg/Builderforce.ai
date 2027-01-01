// @vitest-environment jsdom
/** regression: a header menu is drawn at the end of the page, so the keyboard is taken to it, and back to its button: by Escape, by choosing, and by Tab out of either end. */
import { act, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { StudioPopover } from './StudioPopover';

beforeEach(() => {
  vi.stubGlobal('requestAnimationFrame', (run: FrameRequestCallback) => setTimeout(() => run(0), 0));
  vi.stubGlobal('cancelAnimationFrame', (id: number) => clearTimeout(id));
  vi.useFakeTimers();
});
afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals(); });

const opener = () => screen.getByRole('button', { name: 'menu' });
const control = (name: string) => screen.getByRole('button', { name });
function open() {
  render(<StudioPopover label="menu" trigger="menu">
    {(close) => <><p>words</p><button type="button">first</button><button type="button" disabled>off</button><button type="button" onClick={close}>last</button><button type="button" tabIndex={-1}>skipped</button></>}
  </StudioPopover>);
  opener().focus();
  fireEvent.click(opener());
  act(() => { vi.runAllTimers(); });
}

it('regression: opened, its first control has the keyboard', () => {
  open();
  expect(control('first')).toHaveFocus();
});

it('regression: Escape and a choice give the keyboard back to the button', () => {
  open();
  fireEvent.keyDown(control('first'), { key: 'Escape' });
  expect(screen.queryByRole('dialog')).toBeNull();
  expect(opener()).toHaveFocus();
  fireEvent.click(opener());
  act(() => { vi.runAllTimers(); });
  control('last').focus();
  fireEvent.click(control('last'));
  expect(screen.queryByRole('dialog')).toBeNull();
  expect(opener()).toHaveFocus();
});

it('regression: Tab past the last control goes on from the button, and closes the menu', () => {
  open();
  control('last').focus();
  // Not prevented: the browser itself moves on to what follows the button.
  expect(fireEvent.keyDown(control('last'), { key: 'Tab' })).toBe(true);
  expect(opener()).toHaveFocus();
  expect(screen.queryByRole('dialog')).toBeNull();
});

it('regression: Shift+Tab before the first control is the button itself, and Tab between two controls is the browser\'s', () => {
  open();
  expect(fireEvent.keyDown(control('first'), { key: 'Tab' })).toBe(true);
  expect(control('first')).toHaveFocus();
  expect(fireEvent.keyDown(control('first'), { key: 'Tab', shiftKey: true })).toBe(false);
  expect(opener()).toHaveFocus();
  expect(screen.queryByRole('dialog')).toBeNull();
});
