import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { CreationCanvas } from './CreationCanvas';
import { OwnSurfaceCanvas } from './testing/OwnSurfaceCanvas';
import { openSessionMenu } from './testing/worldPlaces';

vi.mock('next-intl', async () => (await import('@/test/realCatalogTranslations'))
  .realCatalogIntlMock((await import('@/i18n/messages/en.json')).default as Record<string, unknown>));
vi.mock('@/lib/team/useTeamRoster', async () => (await import('@/test/emptyTeamRoster')).emptyTeamRosterMock());

/**
 * THE WEB HEADER IS THE DESIGN'S (agent-world-systems.html): the project menu, where you are, saved, what needs you, people, Share
 * and Brain, and nothing else. Every other thing the old header held stands in the World, once.
 */
const parts = (root: HTMLElement) => [...root.querySelectorAll('[data-header-part]')].map((part) => part.getAttribute('data-header-part'));

/** The canvas on the World, once the World has drawn where you are into the header. */
async function onTheWorld(sessionId: string) {
  render(<CreationCanvas initialSurface="room" sessionId={sessionId} persistence="local" />);
  await screen.findByTestId('agent-world-location');
  return screen.getByTestId('agent-world-header');
}

beforeEach(() => { window.localStorage.clear(); });

describe('regression: the web header holds the design\'s parts and nothing else', { timeout: 120_000 }, () => {
  it('regression: project, location, saved, people, Share and Brain, once each, with no other control', async () => {
    const header = await onTheWorld('header-contents');
    expect(screen.getAllByTestId('agent-world-header')).toHaveLength(1);
    // What needs you is there only while something does (`worldHeaderHost.test.tsx`).
    expect(parts(header).filter((part) => part !== 'needs')).toEqual(['project', 'location', 'search', 'new', 'saved', 'people', 'share', 'brain']);
    const loose = [...header.querySelectorAll('button, a, input, select, summary, [role="button"]')].filter((control) => !control.closest('[data-header-part]'));
    expect(loose).toEqual([]);
    // One control for each part that is one.
    for (const part of ['project', 'people', 'share']) expect(header.querySelectorAll(`[data-header-part="${part}"] button`), part).toHaveLength(1);
    // Nothing of the page's header stands outside that row.
    const region = screen.getByTestId('canvas-header');
    expect([...region.querySelectorAll('button')].filter((control) => !header.contains(control))).toEqual([]);
  });

  it('regression: no strip of stages and no command bar stand on the World', async () => {
    await onTheWorld('header-no-strip');
    const region = within(screen.getByTestId('canvas-header'));
    expect(region.queryByRole('tablist')).toBeNull();
    expect(region.queryAllByRole('tab')).toHaveLength(0);
    for (const gone of ['canvas-command-bar', 'canvas-surface-row', 'stage-toolbar', 'canvas-board-menu', 'canvas-run', 'studio-header']) expect(screen.queryByTestId(gone), gone).toBeNull();
    for (const name of ['Undo canvas change', 'Redo canvas change', 'Run workflow', 'Present', 'Full screen', 'Start call', 'View outcome metrics', 'More session actions']) {
      expect(region.queryByRole('button', { name }), name).toBeNull();
    }
  });

  it('regression: Brain shows whether the chat is open, and its press opens and closes it', async () => {
    const header = await onTheWorld('header-brain');
    const brain = within(header).getByTestId('agent-world-brain');
    const was = brain.getAttribute('aria-pressed');
    expect(['true', 'false']).toContain(was);
    const other = was === 'true' ? 'false' : 'true';
    fireEvent.click(brain);
    await waitFor(() => expect(brain).toHaveAttribute('aria-pressed', other));
    fireEvent.click(brain);
    await waitFor(() => expect(brain).toHaveAttribute('aria-pressed', was!));
  });

  it('regression: the session\'s name in the location opens its details in the World\'s panel: rename and the five phases', async () => {
    const header = await onTheWorld('header-details');
    fireEvent.click(header.querySelector('[data-crumb="session"]')!);
    const details = within(within(screen.getByTestId('agent-world-drawer')).getByTestId('session-details'));
    expect(details.getByTestId('session-details-name')).toBeInTheDocument();
    expect(details.getAllByRole('tab')).toHaveLength(5);
  });
});

describe('regression: what the header no longer holds stands in the World, exactly once', { timeout: 120_000 }, () => {
  it('regression: undo, redo, the agents and the views are in the World\'s bar, and full screen in its view controls', async () => {
    await onTheWorld('header-homes-bar');
    const bar = await screen.findByTestId('world-object-bar');
    // The right edge has no Views of its own beside the bar's.
    expect(screen.getByTestId('agent-world-view-tools').querySelector('.aw-views')).toBeNull();
    for (const name of ['Undo canvas change', 'Redo canvas change', 'Views']) {
      const controls = screen.getAllByRole('button', { name });
      expect(controls, name).toHaveLength(1);
      expect(bar).toContainElement(controls[0]!);
    }
    expect(within(bar).getAllByRole('button', { name: 'Agents' })).toHaveLength(1);
    const full = screen.getAllByRole('button', { name: 'Full screen' });
    expect(full).toHaveLength(1);
    expect(screen.getByTestId('agent-world-zoomrail')).toContainElement(full[0]!);
  });

  it('regression: play, present, recording, the standup, the history, the metrics, the call, publishing and the session\'s menu are in its Tools', async () => {
    await onTheWorld('header-homes-tools');
    fireEvent.click(await screen.findByTestId('world-tools-button'));
    const menu = screen.getByTestId('world-tools-menu');
    for (const name of ['Run workflow', 'Present', 'Record walkthrough', 'Start standup', 'History', 'View outcome metrics', 'Start call', 'Publish', 'More session actions']) {
      const controls = screen.getAllByRole('button', { name });
      expect(controls, name).toHaveLength(1);
      expect(menu).toContainElement(controls[0]!);
    }
  });

  it('regression: the session\'s menu opens from there, has no second History, and closes', async () => {
    await onTheWorld('header-session-menu');
    const menu = within(await openSessionMenu());
    expect(screen.queryByTestId('world-tools-menu')).toBeNull();
    expect(menu.getByRole('button', { name: 'Templates' })).toBeInTheDocument();
    expect(menu.queryByRole('button', { name: 'History' })).toBeNull();
    fireEvent.click(menu.getByRole('button', { name: 'Close More session actions' }));
    expect(screen.queryByTestId('canvas-more-menu')).toBeNull();
  });
});

describe('regression: a surface drawn on its own, with no World to hold its tools', { timeout: 120_000 }, () => {
  it('regression: has the same header, and its commands in one row under it', () => {
    render(<OwnSurfaceCanvas sessionId="header-own-surface" />);
    const header = screen.getByTestId('agent-world-header');
    expect(parts(header)).toEqual(['project', 'location', 'people', 'share', 'brain']);
    expect(header).not.toContainElement(screen.getByTestId('canvas-command-bar'));
    expect(screen.getByTestId('canvas-surface-row')).toContainElement(screen.getByTestId('canvas-command-bar'));
    expect(screen.getAllByTestId('canvas-board-menu')).toHaveLength(1);
  });

  it('regression: the session\'s name opens its details there too, in the one left slide-out, and its menu has the history', async () => {
    render(<OwnSurfaceCanvas sessionId="header-own-details" />);
    fireEvent.click(screen.getByTestId('agent-world-header').querySelector('[data-crumb="session"]')!);
    const panel = await screen.findByRole('dialog', { name: 'Session details' });
    expect(within(panel).getByTestId('session-details-name')).toBeInTheDocument();
    fireEvent.click(within(screen.getByTestId('canvas-board-menu')).getByRole('button', { name: 'More session actions' }));
    expect(within(screen.getByTestId('canvas-more-menu')).getByRole('button', { name: 'History' })).toBeInTheDocument();
  });
});
