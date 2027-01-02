// @vitest-environment jsdom
/** regression: a modal takes the keyboard when it opens, keeps it, and gives it back; what opens over it has it to itself. */
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, expect, it } from 'vitest';
import { SlideOutPanel } from '@/components/SlideOutPanel';
import { ModalOverlay } from './ModalOverlay';

afterEach(cleanup);

const button = (name: string) => screen.getByRole('button', { name });
/** Whether the page took the Tab over from the browser, which moves on by itself otherwise. */
const tab = (shiftKey = false) => !fireEvent.keyDown(document.activeElement ?? document.body, { key: 'Tab', shiftKey });

function Page({ open, inner = false, auto = false }: { open: boolean; inner?: boolean; auto?: boolean }) {
  return (
    <>
      <button type="button">opener</button>
      <ModalOverlay open={open} label="outer">
        <div><button type="button">first</button><button type="button">middle</button><button type="button" autoFocus={auto}>last</button></div>
      </ModalOverlay>
      <ModalOverlay open={inner} label="inner"><div><button type="button">only</button></div></ModalOverlay>
    </>
  );
}

it.each([false, true])('regression: it takes the keyboard from what opened it and gives it back (a control inside takes it itself: %s)', (auto) => {
  const { rerender } = render(<Page open={false} auto={auto} />);
  button('opener').focus();
  rerender(<Page open auto={auto} />);
  expect(auto ? button('last') : screen.getByRole('dialog', { name: 'outer' })).toHaveFocus();
  rerender(<Page open={false} auto={auto} />);
  expect(button('opener')).toHaveFocus();
});

it('regression: Tab goes round inside it, from either end, from the modal itself and from nowhere', () => {
  render(<Page open />);
  expect(tab(true)).toBe(true);
  expect(button('last')).toHaveFocus();
  expect(tab()).toBe(true);
  expect(button('first')).toHaveFocus();
  expect(tab(true)).toBe(true);
  expect(button('last')).toHaveFocus();
  button('middle').focus();
  expect(tab(), 'between the ends the browser moves on').toBe(false);
  button('middle').blur();
  expect(tab()).toBe(true);
  expect(button('first')).toHaveFocus();
});

it('regression: of two, the one on top has the keyboard, and the one under it gets it back', () => {
  const { rerender } = render(<Page open />);
  button('middle').focus();
  rerender(<Page open inner />);
  expect(screen.getByRole('dialog', { name: 'inner' })).toHaveFocus();
  expect(tab()).toBe(false);
  button('only').focus();
  expect(tab()).toBe(true);
  expect(button('only')).toHaveFocus();
  rerender(<Page open />);
  expect(button('middle')).toHaveFocus();
});

it('regression: a panel opened over it keeps the keyboard', () => {
  render(<><ModalOverlay label="under"><div><button type="button">under</button></div></ModalOverlay><SlideOutPanel open onClose={() => undefined} title="Panel"><button type="button">in panel</button></SlideOutPanel></>);
  button('in panel').focus();
  expect(tab()).toBe(false);
  button('in panel').blur();
  expect(tab()).toBe(false);
  expect(button('under')).not.toHaveFocus();
});

it('regression: what took the keyboard as the modal went keeps it', () => {
  const { rerender } = render(<Page open={false} />);
  button('opener').focus();
  rerender(<Page open />);
  rerender(<><button type="button">opener</button><input aria-label="next" autoFocus /></>);
  expect(screen.getByRole('textbox', { name: 'next' })).toHaveFocus();
});
