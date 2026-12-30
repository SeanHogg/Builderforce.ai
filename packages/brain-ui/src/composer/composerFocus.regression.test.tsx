import { act, StrictMode } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { BrainComposer } from './BrainComposer';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

let root: Root;
let title: HTMLInputElement;
let host: HTMLElement;

beforeEach(() => {
  title = document.body.appendChild(document.createElement('input'));
  host = document.body.appendChild(document.createElement('div'));
  root = createRoot(host);
});
afterEach(() => { act(() => root.unmount()); document.body.replaceChildren(); });

const composer = (focusToken?: number, value = '') =>
  <BrainComposer value={value} onChange={vi.fn()} onSubmit={vi.fn()} options={{}} focusToken={focusToken} />;
const show = (focusToken?: number, value = '') => act(() => root.render(composer(focusToken, value)));
const showStrict = (focusToken: number) => act(() => root.render(<StrictMode>{composer(focusToken)}</StrictMode>));
const box = () => host.querySelector('textarea');

it('regression: a composer that loads while a person types in another field leaves them the keyboard', () => {
  title.focus();
  show(0);
  expect(box()).not.toBeNull();
  expect(document.activeElement).toBe(title);
});

it('takes the focus when it loads and nobody is typing', () => {
  show(0);
  expect(document.activeElement).toBe(box());
});

it('takes the focus from another field when a prompt is seeded, with the caret at the end', () => {
  show(0);
  title.focus();
  show(1, 'Plan the launch');
  expect(document.activeElement).toBe(box());
  expect(box()!.selectionStart).toBe('Plan the launch'.length);
});

it('regression: under StrictMode loading is still not a request, and a seeded prompt still is', () => {
  title.focus();
  showStrict(0);
  expect(box()).not.toBeNull();
  expect(document.activeElement).toBe(title);
  showStrict(1);
  expect(document.activeElement).toBe(box());
});

it('takes the focus for the first token of a box that loaded without one', () => {
  show();
  title.focus();
  show(1);
  expect(document.activeElement).toBe(box());
});
