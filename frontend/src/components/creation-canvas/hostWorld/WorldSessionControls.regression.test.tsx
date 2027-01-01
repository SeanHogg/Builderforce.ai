// @vitest-environment jsdom
/** Undo, redo, inviting and the session's menu, where the World has no page header above it: the header's own handlers. */
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';

vi.mock('../chrome/CanvasBoardMenu', () => ({ CanvasBoardMenu: () => <p>menu</p> }));
vi.mock('../chrome/CanvasInviteSheet', () => ({ CanvasInviteSheet: () => <p>sheet</p> }));
vi.mock('../chrome/StudioHeaderActions', () => ({ StudioPersistence: () => <p>saved</p> }));

import { CanvasTestValues } from '../testing/CanvasTestValues';
import { WorldSessionControls } from './WorldSessionControls';

afterEach(cleanup);

function show(canEdit: boolean) {
  const handlers = { undo: { run: vi.fn(), disabled: false }, redo: { run: vi.fn(), disabled: true }, share: { run: vi.fn(), active: true } };
  render(<CanvasTestValues session={{ canEdit }} actions={{ handlers: handlers as never }}><WorldSessionControls /></CanvasTestValues>);
  return handlers;
}
const button = (name: RegExp) => screen.queryByRole<HTMLButtonElement>('button', { name });

it('regression: an editor can undo, redo, invite, see whether it is saved and open the session\'s menu', () => {
  const { undo, redo, share } = show(true);
  fireEvent.click(button(/undoCanvasChange$/)!);
  expect(undo.run).toHaveBeenCalledTimes(1);
  expect(button(/redoCanvasChange$/)!.disabled).toBe(true);
  expect(redo.run).not.toHaveBeenCalled();
  fireEvent.click(button(/inviteCollaborators$/)!);
  expect(share.run).toHaveBeenCalledTimes(1);
  expect(button(/inviteCollaborators$/)!.getAttribute('aria-expanded')).toBe('true');
  for (const part of ['saved', 'menu', 'sheet']) expect(screen.getByText(part)).toBeTruthy();
});

it('regression: a viewer has nothing to undo', () => {
  show(false);
  expect(button(/undoCanvasChange$/)).toBeNull();
  expect(button(/redoCanvasChange$/)).toBeNull();
  expect(screen.getByText('menu')).toBeTruthy();
});
