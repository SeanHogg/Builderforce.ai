// @vitest-environment jsdom
/** regression: the towns, the HQ, the sessions and the landscape are the workspace's, and could only be moved from inside a session. */
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';

const seen = vi.hoisted(() => ({ signedIn: true }));
vi.mock('next-intl', async () => (await import('@/test/realCatalogTranslations'))
  .realCatalogIntlMock((await import('@/i18n/messages/en.json')).default as Record<string, unknown>));
vi.mock('@/lib/AuthContext', () => ({ useOptionalAuth: () => ({ isAuthenticated: seen.signedIn }) }));

import { openWorldLayout, worldLayoutState } from '@/lib/canvas/worldLayoutStore';
import { changeLayout, forgetBuildHistory } from './buildHistory';
import { WholeWorldBuild } from './WholeWorldBuild';
import { buildState, leaveBuild } from './worldBuildStore';

const asked = vi.fn();
beforeEach(() => {
  localStorage.clear();
  seen.signedIn = true;
  asked.mockReset();
  vi.stubGlobal('fetch', asked);
  openWorldLayout('someone:else');
  openWorldLayout(null);
});
afterEach(() => { cleanup(); leaveBuild(); forgetBuildHistory(); vi.unstubAllGlobals(); });

const open = () => render(<><header><WholeWorldBuild /></header><div data-whole-world=""><div className="aw-stage" /></div></>);
const button = () => screen.getByTestId('whole-world-build');
const row = () => within(screen.getByRole('toolbar', { name: 'Build: what to move' }));
const lamps = () => Object.keys(worldLayoutState().layout.decor);

it('regression: with no session open Build has the same row on the World\'s stage, and says what needs a session', () => {
  const { container } = open();
  fireEvent.click(button());
  expect(button()).toHaveAttribute('aria-pressed', 'true');
  expect(container.querySelector('.aw-stage')).toContainElement(screen.getByTestId('world-build-row'));
  expect(row().getAllByRole('button').map((one) => one.textContent)).toEqual(['Object', 'System', 'Session', 'Landscape', 'Move here…', 'Undo', 'Redo', 'Done']);
  expect(screen.getByRole('status')).toHaveTextContent('Drag a building, town, kiosk or HQ. Drag empty ground to pan.');
  const system = row().getByRole('button', { name: 'System' });
  expect(system).toHaveAttribute('aria-disabled', 'true');
  expect(system).toHaveAttribute('title', 'Open a session to move its Systems');
  const done = row().getByRole('button', { name: 'Done' });
  done.focus();
  fireEvent.click(done);
  expect(screen.queryByTestId('world-build-row')).toBeNull();
  expect(button()).toHaveFocus();
});

it('regression: its steps are taken back and done again from the row and with the keys, as on a board', async () => {
  open();
  fireEvent.click(button());
  expect(row().getByRole('button', { name: 'Undo' })).toHaveAttribute('aria-disabled', 'true');
  await act(async () => { await changeLayout({ decor: { 'd-1': { kind: 'lamp', x: 1, z: 2 } } }); });
  fireEvent.click(row().getByRole('button', { name: 'Undo' }));
  await waitFor(() => expect(row().getByRole('button', { name: 'Redo' })).not.toHaveAttribute('aria-disabled'));
  expect(lamps()).toEqual([]);
  fireEvent.click(row().getByRole('button', { name: 'Redo' }));
  await waitFor(() => expect(row().getByRole('button', { name: 'Undo' })).not.toHaveAttribute('aria-disabled'));
  expect(lamps()).toEqual(['d-1']);
  await act(async () => { fireEvent.keyDown(window, { key: 'z', ctrlKey: true }); });
  expect(lamps()).toEqual([]);
  await act(async () => { fireEvent.keyDown(window, { key: 'Z', ctrlKey: true, shiftKey: true }); });
  expect(lamps()).toEqual(['d-1']);
});

it('regression: signed out, Build says what it needs and asks the workspace nothing', () => {
  seen.signedIn = false;
  open();
  fireEvent.click(button());
  expect(button()).toHaveAttribute('aria-disabled', 'true');
  expect(button()).toHaveAttribute('title', 'Sign in to use this.');
  expect(buildState().on).toBe(false);
  expect(asked).not.toHaveBeenCalled();
});

it('regression: who may not change the workspace\'s ground is told so', () => {
  openWorldLayout('person:workspace');
  open();
  fireEvent.click(button());
  expect(button()).toHaveAttribute('title', 'Your role in this workspace cannot change the landscape');
  expect(buildState().on).toBe(false);
});
