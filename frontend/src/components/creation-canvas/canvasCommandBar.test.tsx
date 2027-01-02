import { describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, within } from '@testing-library/react';

vi.mock('next-intl', async () => (await import('@/test/realCatalogTranslations'))
  .realCatalogIntlMock((await import('@/i18n/messages/en.json')).default as Record<string, unknown>));
vi.mock('@/lib/team/useTeamRoster', async () => (await import('@/test/emptyTeamRoster')).emptyTeamRosterMock());

import { canvasAppEntry, canvasAppFiles } from '@/lib/canvasApp';
import { CreationCanvas } from './CreationCanvas';
import { OwnSurfaceCanvas } from './testing/OwnSurfaceCanvas';
import { canvasPhaseStorageKey } from '@/lib/canvasPhases';
import { addWorldObject, findWorldPlaces, openWorldPlace } from './testing/worldPlaces';

describe('the floating command bar', () => {
  it('regression: the header keeps navigation and Share, with no commands and no Publish or Stop (moved to the object panel, user decision 2026-12-12)', () => {
    render(<CreationCanvas sessionId="studio-header-tools" lens="canvas" persistence="local" />);
    const header = within(screen.getByTestId('agent-world-header'));
    expect(header.getByTestId('project-menu')).toBeVisible();
    expect(screen.queryByTestId('canvas-command-bar')).toBeNull();
    expect(header.getByRole('button', { name: 'Share' })).toBeVisible();
    // regression: Publish is the object panel's, not the global header's (agent-world §4.7).
    expect(header.queryByRole('button', { name: 'Publish' })).toBeNull();
    expect(header.queryByRole('button', { name: /^(Stop|Restart)/ })).toBeNull();
    expect(header.queryByRole('button', { name: 'Make it real' })).toBeNull();
    expect(header.queryByRole('tab', { name: 'Board' })).toBeNull();
    expect(header.queryByRole('button', { name: 'Board' })).toBeNull();
  });

  it('is one bar, on a surface drawn on its own, and the chrome band it replaced is gone', () => {
    render(<OwnSurfaceCanvas sessionId="command-bar-one" />);

    expect(screen.getAllByTestId('canvas-command-bar')).toHaveLength(1);
    expect(within(screen.getByTestId('canvas-roster-invite')).getByRole('button', { name: 'Share' })).toBeInTheDocument();
    expect(screen.queryByRole('group', { name: 'Canvas view' })).toBeNull();
  });

  /**
   * The whole point of the consolidation. Run is offered on the board because the board
   * is where somebody asks "how do I see this thing work" — the question this canvas
   * could not answer at all, and the one the entire redesign started from.
   *
   * The gate is the APP PROJECTION, not the object count: a board holding a Brain
   * conversation and three notes has plenty of objects and nothing to run, and a Run
   * button over it is a promise that lands on an empty frame.
   */
  it('gates Run on there being an app, not on there being objects', () => {
    const note = { id: 'n1', data: { kind: 'note', title: 'Ideas' } };
    const draft = { id: 'n2', data: { kind: 'code', title: 'Notes', code: 'const x = 1;' } };
    const page = { id: 'n3', data: { kind: 'code', path: 'index.html', code: '<h1>Live</h1>' } };

    // Objects, and even source, are not an app: a lone module has no page to open.
    expect(canvasAppEntry(canvasAppFiles([note]))).toBeNull();
    expect(canvasAppEntry(canvasAppFiles([note, draft]))).toBeNull();
    // A page is.
    expect(canvasAppEntry(canvasAppFiles([note, draft, page]))?.path).toBe('index.html');
  });

  it('offers no Run over a board that builds nothing yet', async () => {
    // The App is offered from Make on; what plays it is the World's object panel.
    window.localStorage.setItem(canvasPhaseStorageKey('command-bar-run'), 'make');
    render(<CreationCanvas sessionId="command-bar-run" persistence="local" />);
    await openWorldPlace('App');

    // A fresh board carries a Brain conversation and nothing else.
    expect(await screen.findByTestId('agent-world-object')).toBeInTheDocument();
    expect(screen.queryByTestId('agent-world-object-run')).toBeNull();
  });

  /**
   * ONE picker, two doors. The button and a node's centre `+` open the SAME component,
   * which is what stops "choose an object" being two interactions with two searches and
   * two ideas of what exists. This used to be six circles — five that pre-filtered a
   * group by colour alone, plus a sixth that opened everything — but a dot with no
   * glyph told nobody what it did, so the shortlist collapsed into its own "everything"
   * door and the picker's own rail is what still narrows to one group.
   */
  it('opens the shared picker on every group, and its own rail still narrows to one', async () => {
    render(<CreationCanvas sessionId="command-bar-quick-add" persistence="local" />);

    fireEvent.click(await screen.findByTestId('canvas-quick-add'));
    const picker = screen.getByTestId('canvas-object-picker');

    // No group is chosen for the person: the one button always opens on the popular ones, and Everything is beside them.
    expect(within(picker).getByRole('button', { name: 'Popular' })).toHaveAttribute('aria-pressed', 'true');
    fireEvent.click(within(picker).getByRole('button', { name: 'Everything' }));
    expect(within(picker).getByRole('button', { name: 'Everything' })).toHaveAttribute('aria-pressed', 'true');

    // The rail is where narrowing still happens — the shortlist's circles pointed here,
    // and removing them did not remove the destination.
    fireEvent.click(within(picker).getByRole('button', { name: 'Agents' }));
    expect(within(picker).getByRole('button', { name: 'Agents' })).toHaveAttribute('aria-pressed', 'true');
    expect(within(picker).getByRole('button', { name: 'Everything' })).toHaveAttribute('aria-pressed', 'false');
    expect(within(picker).getByTestId('canvas-picker-agent')).toBeInTheDocument();
    // A kind from another group is NOT listed while a group is open...
    expect(within(picker).queryByTestId('canvas-picker-website')).toBeNull();

    // ...but searching ignores the open group on purpose. Somebody who narrows to Agents
    // and types "website" wants the website, not an empty list.
    fireEvent.change(within(picker).getByRole('textbox'), { target: { value: 'website' } });
    expect(within(picker).getByTestId('canvas-picker-website')).toBeInTheDocument();
  });

  it('adds the object the picker was asked for', async () => {
    render(<CreationCanvas sessionId="command-bar-pick" persistence="local" />);
    // Counted, not asserted-present: a new session is seeded with demo objects, so "it is
    // there" could be true before the press and pass whether or not the picker did anything.
    const websites = async () => (await findWorldPlaces('Website concept')).length;
    const before = await websites();

    await addWorldObject('website');

    expect(await websites()).toBe(before + 1);
    // It closes behind itself — a picker that stays open over the thing it just made is
    // a picker in the way.
    expect(screen.queryByTestId('canvas-object-picker')).toBeNull();
  });
});
