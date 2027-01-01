import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, within } from '@testing-library/react';

vi.mock('next-intl', async () => (await import('@/test/realCatalogTranslations'))
  .realCatalogIntlMock((await import('@/i18n/messages/en.json')).default as Record<string, unknown>));
vi.mock('@/lib/team/useTeamRoster', async () => (await import('@/test/emptyTeamRoster')).emptyTeamRosterMock());

import {
  canvasChromeShows,
  readCanvasBarCollapsed,
  writeCanvasBarCollapsed,
} from '@/lib/canvasChrome';
import { CreationCanvas } from './CreationCanvas';
import { OwnSurfaceCanvas } from './testing/OwnSurfaceCanvas';
import { openPeople } from './testing/worldPlaces';

/**
 * **Collapse hides controls, never status.**
 *
 * The rule the operator settled: a folded session bar keeps saying what the canvas is
 * doing — who is in it, whether the connection is live, whether a run is happening — and
 * gives up only the things you press. A collapsed roster is a team nobody can see is
 * working, and on a shared board that is somebody editing next to people they cannot see.
 *
 * These assert the table, and then assert that the bar actually obeys it — because a
 * rule that only the registry knows is a rule the header can quietly contradict.
 */

/** Every slot the registry declares. It was derived from the placement table; with that
 *  table gone it is stated once here, which is also the list a new slot has to join. */
const ALL_SLOTS = ['saveState', 'roster', 'surfaces', 'actions', 'handoff', 'surfaceControls', 'surfaceStatus'] as const;

describe('the canvas chrome rule', () => {
  it('keeps every status slot and drops every control when folded', () => {
    // Expanded, everything is on screen — a collapse that changes nothing when off
    // would make the whole table unfalsifiable.
    for (const slot of ['saveState', 'roster', 'surfaces', 'actions', 'handoff', 'surfaceControls', 'surfaceStatus'] as const) {
      expect(canvasChromeShows(slot, false)).toBe(true);
    }

    // What the canvas IS — kept.
    expect(canvasChromeShows('saveState', true)).toBe(true);
    expect(canvasChromeShows('roster', true)).toBe(true);
    expect(canvasChromeShows('surfaceStatus', true)).toBe(true);

    // What you DO to it — gone.
    expect(canvasChromeShows('surfaces', true)).toBe(false);
    expect(canvasChromeShows('actions', true)).toBe(false);
    expect(canvasChromeShows('handoff', true)).toBe(false);
    expect(canvasChromeShows('surfaceControls', true)).toBe(false);
  });

  /** The two halves of a runtime's contribution land on opposite sides on purpose: an
   *  app that is running has to keep saying so after its Run button is folded away. */
  it('splits a runtime\'s contribution across the rule rather than treating it as one thing', () => {
    expect(canvasChromeShows('surfaceControls', true)).toBe(false);
    expect(canvasChromeShows('surfaceStatus', true)).toBe(true);
  });

  /**
   * WHERE a slot is drawn is no longer this registry's question, and the tests that
   * asserted it went with the table.
   *
   * There used to be a `SLOT_PLACE` map and `canvasChromeSlotsIn(place)`, which the
   * command bar iterated so the bar's order was stated once rather than read off a column
   * of JSX. The bar has no linear order any more: its groups are the ARC, and that order
   * belongs to `CANVAS_BAR_GROUP_ORDER`. The roster and the doors out are contributions
   * INTO those groups rather than regions beside them, so a table naming a region per slot
   * was describing a layout that had stopped existing.
   *
   * What still has to hold is the property those placement tests were really protecting:
   * the things that survive a fold are the things a folded bar can still show.
   */
  it('spares exactly the three status slots when the bar folds', () => {
    const survivors = ALL_SLOTS.filter((slot) => canvasChromeShows(slot, true));
    expect([...survivors].sort()).toEqual(['roster', 'saveState', 'surfaceStatus']);
  });

  /** Publish is gated apart from the glyphs that act on the board — a word opens somewhere
   *  else, a glyph acts here — which is what lets the bar stand the doors out down on a
   *  fold while the roster beside them stays. */
  it('folds the door out of the canvas, and never the roster', () => {
    expect(canvasChromeShows('handoff', true)).toBe(false);
    expect(canvasChromeShows('actions', true)).toBe(false);
    expect(canvasChromeShows('roster', true)).toBe(true);
  });

  /**
   * THE CANVAS DOES NOT OFFER TO SAVE. Keeping a local board means taking an account,
   * and the header CTA already makes that offer — so a `save` slot here would be the
   * second bar on one screen saying the same word, which is what this registry exists
   * to prevent. `saveState` stays: reporting where the board lives is a FACT, and the
   * fact is not the offer.
   */
  it('has no save slot, because the header is the one place that offers to keep the work', () => {
    expect(ALL_SLOTS).not.toContain('save');
    expect(ALL_SLOTS).toContain('saveState');
  });
});

describe('the collapsed session bar', () => {
  beforeEach(() => { window.localStorage.clear(); });

  /** Expanded by default: a first-time visitor must not meet a canvas whose controls
   *  are already hidden behind a chevron they have never seen. */
  it('starts expanded and remembers the fold', () => {
    expect(readCanvasBarCollapsed()).toBe(false);
    writeCanvasBarCollapsed(true);
    // The key is a contract with every board already saved in a browser: renaming it
    // would expand every folded bar once. Spelled out here so that rename is a test.
    expect(window.localStorage.getItem('builderforce:create:barCollapsed')).toBe('true');
    expect(readCanvasBarCollapsed()).toBe(true);
    writeCanvasBarCollapsed(false);
    expect(readCanvasBarCollapsed()).toBe(false);
  });

  it('keeps navigation, sharing and presence visible with editing tools collapsed', () => {
    // Navigation is the way back to the World: there is no surface switcher (only the World). Only a surface drawn on its own
    // has a bar to fold; over the World there is none.
    render(<OwnSurfaceCanvas sessionId="chrome-collapse-test" />);

    // Expanded: the way back to the World and Share are both reachable.
    expect(screen.getByTestId('surface-tools-world')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Share' })).toBeInTheDocument();

    fireEvent.click(screen.getByTestId('canvas-bar-collapse'));

    expect(screen.getByTestId('surface-tools-world')).toBeVisible();
    expect(screen.getByRole('button', { name: 'Share' })).toBeVisible();

    // Navigation, sharing and status stay visible. The roster is the reason the rule exists — the pill
    // itself has nothing to say at rest any more (no ambient "Saved on this device"),
    // so it is not a fixture to assert on here.
    // The roster survives the collapse in the header, whose faces open it.
    const roster = openPeople();
    expect(within(roster).getAllByRole('button').length).toBeGreaterThan(0);
    expect(screen.getAllByLabelText('Active collaborators')).toEqual([roster]);
  });

  it('anchors sharing and exporting to the header Share button', () => {
    render(<CreationCanvas sessionId="chrome-roster-invite-test" persistence="local" />);
    const header = within(screen.getByTestId('canvas-header'));
    fireEvent.click(within(header.getByTestId('canvas-roster-invite')).getByRole('button', { name: 'Share' }));
    const dialog = header.getByRole('dialog', { name: 'Invite collaborators' });
    expect(within(dialog).getByRole('button', { name: 'Export' })).toBeVisible();
    expect(within(dialog).queryByRole('button', { name: 'Publish' })).toBeNull();
  });

  /** A collapse with no way back is a one-way door, so the toggle is the one control
   *  that is never folded away — and it says which direction it goes in. */
  it('never folds away its own toggle', () => {
    render(<OwnSurfaceCanvas sessionId="chrome-toggle-test" />);
    const toggle = () => screen.getByTestId('canvas-bar-collapse');

    expect(toggle()).toHaveAttribute('aria-pressed', 'false');
    expect(toggle()).toHaveAccessibleName('Collapse the toolbar');

    fireEvent.click(toggle());
    expect(toggle()).toHaveAttribute('aria-pressed', 'true');
    expect(toggle()).toHaveAccessibleName('Show the toolbar');

    fireEvent.click(toggle());
    expect(screen.getByRole('button', { name: 'Share' })).toBeInTheDocument();
  });
});
