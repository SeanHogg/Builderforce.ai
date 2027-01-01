// @vitest-environment jsdom
/** Saved, people and, after what needs you, Share, where the World has no page header above it: the page header's own pieces and handlers. */
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';

vi.mock('../chrome/CanvasInviteSheet', () => ({ CanvasInviteSheet: () => <p>sheet</p> }));
vi.mock('../chrome/CanvasSaveChip', () => ({ CanvasSaveChip: () => <p>saved</p> }));
vi.mock('../chrome/HeaderPeople', () => ({ HeaderPeople: () => <p>people</p> }));

import { CanvasTestValues } from '../testing/CanvasTestValues';
import { SessionShare } from '../chrome/SessionHeaderParts';
import { WorldSessionControls } from './WorldSessionControls';

afterEach(cleanup);

function show(canEdit: boolean) {
  const handlers = { undo: { run: vi.fn(), disabled: false }, redo: { run: vi.fn(), disabled: true }, share: { run: vi.fn(), active: true } };
  const view = render(<CanvasTestValues session={{ canEdit }} actions={{ handlers: handlers as never }}><WorldSessionControls /><SessionShare /></CanvasTestValues>);
  return { ...handlers, view };
}
const button = (name: RegExp) => screen.queryByRole<HTMLButtonElement>('button', { name });
const parts = (root: HTMLElement) => [...root.querySelectorAll('[data-header-part]')].map((part) => part.getAttribute('data-header-part'));

it.each([['an editor', true], ['a viewer', false]])('regression: %s sees whether it is saved, who is here and Share, and nothing else', (_who, canEdit) => {
  const { share, view } = show(canEdit);
  expect(parts(view.container)).toEqual(['saved', 'people', 'share']);
  for (const part of ['saved', 'people']) expect(screen.getByText(part).closest(`[data-header-part="${part}"]`)).not.toBeNull();
  expect(screen.getAllByRole('button')).toHaveLength(1);
  fireEvent.click(button(/share$/)!);
  expect(share.run).toHaveBeenCalledTimes(1);
  expect(button(/share$/)!.getAttribute('aria-expanded')).toBe('true');
});

it('regression: undo and redo are the World bar\'s, so the header draws neither', () => {
  show(true);
  expect(button(/undoCanvasChange$/)).toBeNull();
  expect(button(/redoCanvasChange$/)).toBeNull();
});

it('regression: the sheet Share opens stands over the page, not inside the header', () => {
  const { view } = show(true);
  expect(view.container).not.toContainElement(screen.getByText('sheet'));
  expect(document.body).toContainElement(screen.getByText('sheet'));
});
