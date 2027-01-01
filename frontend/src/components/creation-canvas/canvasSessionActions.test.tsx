import { describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, within } from '@testing-library/react';

// The copy IS the assertion here, exactly as it is for the surface switcher: a session
// bar whose buttons are named "creationCanvas.undoCanvasChange" tells nobody what they
// do. One shared resolver, so this file cannot drift from the catalog the app ships.
vi.mock('next-intl', async () => (await import('@/test/realCatalogTranslations'))
  .realCatalogIntlMock((await import('@/i18n/messages/en.json')).default as Record<string, unknown>));
vi.mock('@/lib/team/useTeamRoster', async () => (await import('@/test/emptyTeamRoster')).emptyTeamRosterMock());

import {
  CANVAS_SESSION_ACTIONS,
  canvasSessionActionsFor,
  canvasSessionClusters,
} from '@/lib/canvasSessionActions';
import { CANVAS_SURFACES, canvasSurfaceDefinition } from '@/lib/canvasSurfaces';
import { CANVAS_BAR_GROUP_ORDER, canvasBarGroup } from '@/lib/canvasBarGroups';
import enMessages from '@/i18n/messages/en.json';
import { CreationCanvas } from './CreationCanvas';
import { OwnSurfaceCanvas } from './testing/OwnSurfaceCanvas';
import { openPeople, openSessionMenu } from './testing/worldPlaces';

/**
 * The other half of the session bar: what you can DO to the canvas you are on.
 *
 * These assert the two properties the registry exists to guarantee — that an action
 * cannot fall off a small screen by omission, and that the invite panel has exactly one
 * door. Both used to be true only by accident, and one of them was not true at all.
 */

const CANVAS_COPY = (enMessages as { creationCanvas: Record<string, unknown> }).creationCanvas;

/**
 * A `labelKey` resolved the way next-intl resolves it — by PATH.
 *
 * This was a flat index, which quietly assumed every action's copy sits at the top
 * of the `creationCanvas` namespace. That is an accident of the eleven actions that
 * happened to exist, not the property these tests are guarding: the invariant is
 * that every action IS named in the shipped catalog, and an action whose copy lives
 * with the rest of its feature (`walkthrough.action`) satisfies it just as well.
 * The flat lookup returned `undefined` for one, which then matched every unnamed
 * button in the sheet — a guard failing for a reason that had nothing to do with
 * what it exists to catch.
 */
function canvasCopy(key: string): unknown {
  return key.split('.').reduce<unknown>(
    (current, segment) => (current && typeof current === 'object' ? (current as Record<string, unknown>)[segment] : undefined),
    CANVAS_COPY,
  );
}

describe('canvas session action registry', () => {
  it('declares every action exactly once, with a unique order', () => {
    const ids = CANVAS_SESSION_ACTIONS.map((def) => def.id);
    expect(new Set(ids).size).toBe(ids.length);
    expect(new Set(CANVAS_SESSION_ACTIONS.map((def) => def.order)).size).toBe(ids.length);
  });

  /**
   * THE ONE THIS FILE EXISTS FOR, restated for a phone that no longer has a bar.
   *
   * A phone used to lose undo, redo, diagnostics, the outcome scorecard and every route
   * to the invite panel to a blanket `display:none` on a class name — five actions, none
   * of them declared missing anywhere. The first fix declared PLACEMENT as data
   * (`phone: 'bar' | 'menu'`) and asserted the two halves were complements.
   *
   * The second fix removed the question. There is no phone command bar to split a list
   * across: the composer's "+" opens ONE sheet built from this registry. So the property
   * to guard is no longer "the two sets are complements" but the simpler one underneath
   * it — every action a surface offers is reachable, from one place, with a name. The
   * rendered half of that is in `the session actions on the canvas` below.
   */
  it('offers every action a surface can answer, with nothing filed as unreachable', () => {
    for (const surface of CANVAS_SURFACES) {
      const offered = canvasSessionActionsFor(surface.id);
      // No duplicates: one entry per action, so a sheet built from this cannot draw one
      // command twice.
      expect(new Set(offered.map((def) => def.id)).size).toBe(offered.length);
      // Every one of them is NAMED — the phone sheet words every tile, and a tile whose
      // label resolved to a dotted key is a tile nobody can read.
      for (const def of offered) expect(typeof canvasCopy(def.labelKey)).toBe('string');
    }
    // Nothing carries a placement axis any more; the field is gone from the type, and
    // this is the guard that it does not creep back as an untyped property.
    for (const def of CANVAS_SESSION_ACTIONS) {
      expect(def).not.toHaveProperty('phone');
    }
  });

  /**
   * THE SECOND ONE THIS FILE EXISTS FOR. The bar used to be the same eight buttons on
   * every surface, which put "read the outcome numbers for this board" and "run the
   * canvas diagnostics" on a conversation that has no objects on it — two controls whose
   * only possible answer is nothing.
   *
   * The fix is a REQUIREMENT, not a list of surfaces: an action says it needs objects and
   * the surface registry answers from `worldReading`, which every World surface already
   * declares. That is what this asserts — including the property that makes it worth
   * doing, that a surface nobody has added yet composes correctly without editing here.
   */
  it('drops the actions a surface cannot answer, from what the surface declares', () => {
    const on = (surface: Parameters<typeof canvasSessionActionsFor>[0]) =>
      canvasSessionActionsFor(surface).map((def) => def.id);

    // The World draws the objects in either reading: its ground is where they stand, are moved,
    // drawn beside and run, so the outcome scorecard belongs on it.
    for (const world of ['room', 'knowledge'] as const) expect(on(world)).toEqual(expect.arrayContaining(['outcomes', 'run', 'prove', 'walkthrough', 'draw']));

    // Chat is the zero-object surface, and the app surface draws a running app rather
    // than the board's objects. Neither has deliverables to score.
    expect(on('chat')).not.toContain('outcomes');
    expect(on('app')).not.toContain('outcomes');

    // regression: there is NO bar diagnostics on any surface. It was a second diagnostics
    // ("Canvas diagnostics") beside the ONE report the Brain chat's ••• menu copies — which
    // is drawn on every surface the Brain panel is, so nothing lost its failure report.
    for (const surface of CANVAS_SURFACES) {
      expect(on(surface.id) as readonly string[]).not.toContain('diagnostics');
    }
    for (const surface of ['chat', 'room', 'app'] as const) {
      expect(on(surface)).toEqual(expect.arrayContaining(['undo', 'redo', 'fullscreen', 'share', 'publish']));
    }

    // THE CALL IS EVERY MODALITY'S. A conversation is as callable as a board, a 3D space
    // or a running app — the room is anchored to the CANVAS, not to what you are reading
    // it through — so it needs nothing from the surface and survives on all of them,
    // including any added later.
    for (const surface of CANVAS_SURFACES) {
      expect(on(surface.id)).toContain('call');
      // …and the standup beside it: a meeting about the canvas is not a feature of
      // the room, so it is offered wherever the call is.
      expect(on(surface.id)).toContain('standup');
    }

    // Derived, not hand-listed: every action kept is one the surface can answer.
    for (const surface of CANVAS_SURFACES) {
      const def = canvasSurfaceDefinition(surface.id);
      for (const action of canvasSessionActionsFor(surface.id)) {
        if (action.needs === 'objects') expect(def.worldReading).toBeDefined();
      }
    }
  });

  /** A cluster is a trough, and a trough is what says "these are the same kind of
   *  thing". Contiguity is what makes the grouping visible rather than merely intended. */
  it('groups the bar into contiguous clusters that each have a name', () => {
    const clusters = canvasSessionClusters();
    // Every action lands in exactly one cluster, in declaration order.
    expect(clusters.flatMap((group) => group.actions.map((def) => def.id)))
      .toEqual([...CANVAS_SESSION_ACTIONS].sort((a, b) => a.order - b.order).map((def) => def.id));
    // A cluster appears once: an id that came back twice means the orders interleave two
    // sets, which draws one of them as two troughs with a gap between them.
    const names = clusters.map((group) => group.cluster);
    expect(new Set(names).size).toBe(names.length);

    // Every cluster that draws a trough carries a real, translated group name — read from
    // the GROUP registry, which is the one place a group is named now. The clusters used
    // to carry a `sessionActionCluster.*` string of their own beside the caption's
    // `barGroup.*`, which is two strings behind one set of buttons.
    for (const group of clusters) {
      const label = canvasCopy(canvasBarGroup(group.cluster).labelKey);
      expect(typeof label, group.cluster).toBe('string');
      expect(label as string).not.toMatch(/^creationCanvas\./);
    }
  });

  /** The label keys are pointers at copy that already exists — a registry that invented a
   *  second wording for "Undo canvas change" would put two strings behind one button. */
  it('names every action from the shipped catalog', () => {
    for (const def of CANVAS_SESSION_ACTIONS) {
      for (const key of [def.labelKey, def.activeLabelKey, def.titleKey]) {
        if (!key) continue;
        expect(typeof canvasCopy(key)).toBe('string');
      }
    }
  });
});

describe('the session actions on the canvas', () => {
  const bar = () => screen.getByTestId('canvas-command-bar');

  /**
   * The grouping the bar was missing. Undo/redo were segmented and the three view actions
   * beside them were not, so five icons of equal weight said nothing about which belonged
   * with which. The assertion is on the group, not on a class name — a hashed CSS-module
   * class is not what a future refactor has to keep true.
   */
  it('files each command under the stage of the arc it serves', () => {
    render(<OwnSurfaceCanvas sessionId="session-actions-cluster-test" />);

    // Shaping what is on the board is MAKE.
    const make = screen.getByRole('group', { name: 'Make — shape what is in the session' });
    expect(within(make).getByRole('button', { name: 'Undo canvas change' })).toBeInTheDocument();
    expect(within(make).getByRole('button', { name: 'Redo canvas change' })).toBeInTheDocument();

    // Reading the board is MEASURE, and it is a DIFFERENT group — not four more buttons
    // in the one beside it, which is what `Tools` had become.
    const measure = screen.getByRole('group', { name: 'Measure — read how it is doing' });
    expect(within(measure).getByRole('button', { name: 'View outcome metrics' })).toBeInTheDocument();
    expect(bar()).toContainElement(measure);

    // FULL SCREEN IS IN NEITHER. It answers no stage's question — it is done to the
    // board, not to the work — so it sits in the one group that names no stage. Filing it
    // under `Tools` beside the diagnostics report is exactly how that shelf formed.
    const board = screen.getByRole('group', { name: 'This session' });
    expect(within(board).getByRole('button', { name: 'Full screen' })).toBeInTheDocument();
    expect(within(measure).queryByRole('button', { name: 'Full screen' })).toBeNull();
    expect(within(make).queryByRole('button', { name: 'Full screen' })).toBeNull();
  });

  /**
   * THE PHONE'S COMMAND BAR, AS ONE SHEET.
   *
   * This used to assert "the ••• sheet carries exactly the complement of the phone bar",
   * which was the right guard while a 360px bar held two buttons and the sheet held the
   * rest. There is no phone bar now — the composer's "+" opens this sheet, and the
   * property worth guarding is the stronger one: EVERY action the surface offers is in
   * it, including the doors out and the roster's Share, which the old overflow
   * deliberately excluded because they had a second home on the bar.
   *
   * It is rendered by opening the trigger directly rather than at a phone width, because
   * jsdom has no viewport: `usePhoneViewport` answers `false` here, which is exactly the
   * desktop arrangement, and the sheet is the same component either way.
   */
  it('carries every registry action for the surface in the actions sheet', async () => {
    render(<CreationCanvas initialSurface="room" sessionId="session-actions-sheet-test" persistence="local" />);

    // Several actions (`run`, `outcomes`, `prove`) declare `needs: 'objects'` and the
    // host withdraws them at runtime until the canvas actually holds one — a different
    // question from whether the surface can carry objects at all.
    fireEvent.click(await screen.findByTestId('canvas-quick-add'));
    fireEvent.click(screen.getByTestId('canvas-picker-task'));

    fireEvent.click(screen.getByTestId('canvas-actions-trigger'));
    const sheet = screen.getByTestId('canvas-actions-sheet');

    for (const def of canvasSessionActionsFor('room')) {
      // A local board withdraws Prove rather than gating it — the header already offers
      // "Keep your work" for the same canvas. The registry still lists it; the host does
      // not. Assert the withdrawal below instead of treating the registry as the sheet.
      if (def.id === 'prove') continue;
      const label = canvasCopy(def.labelKey) as string;
      expect(within(sheet).getByRole('button', { name: label }), def.id).toBeInTheDocument();
    }
    // The doors out are IN it — they were the one thing the old overflow left out,
    // because they had a worded button of their own on a bar a phone no longer draws.
    expect(within(sheet).getByRole('button', { name: 'Publish' })).toBeInTheDocument();
    expect(within(sheet).queryByRole('button', { name: 'Prove it' })).toBeNull();
    // …under the SAME arc captions the desktop bar uses, resolved by the same component,
    // so the two chromes cannot drift into two vocabularies for one set of groups — and
    // in the SAME order the bar walks them (`CANVAS_BAR_GROUP_ORDER`).
    const groups = within(sheet).getAllByRole('group')
      .map((el) => el.getAttribute('data-group'))
      .filter((id): id is string => Boolean(id));
    expect(groups).toEqual([...CANVAS_BAR_GROUP_ORDER]);
  });

  /** A sheet is responsible for being closable — from its own header and on Escape.
   *  Both come from being a `CanvasMenuSheet`, which is why the actions sheet gets them
   *  by construction rather than by remembering to add them. */
  it('closes the actions sheet from its header and on Escape', () => {
    render(<CreationCanvas initialSurface="room" sessionId="session-actions-sheet-close-test" persistence="local" />);

    fireEvent.click(screen.getByTestId('canvas-actions-trigger'));
    fireEvent.click(within(screen.getByTestId('canvas-actions-sheet')).getByRole('button', { name: 'Close Actions' }));
    expect(screen.queryByTestId('canvas-actions-sheet')).toBeNull();

    fireEvent.click(screen.getByTestId('canvas-actions-trigger'));
    expect(screen.getByTestId('canvas-actions-sheet')).toBeInTheDocument();
    fireEvent.keyDown(document, { key: 'Escape' });
    expect(screen.queryByTestId('canvas-actions-sheet')).toBeNull();
  });

  /**
   * THE CALL IS WITH THE OTHER ACTIONS, ON EVERY SURFACE — and its dock is not.
   *
   * Starting a call used to be a dormant band across the bottom of the shell: chrome of
   * its own, on every canvas, for a call almost nobody was about to make, and the one
   * canvas action that lived nowhere near the others. It is a registry action now, so it
   * is wherever the rest of them are.
   *
   * A local board with no shared session has no room to open, so the control is drawn and
   * inert rather than absent — "you cannot call from here yet" is a thing the bar should
   * say, and a missing button says nothing.
   */
  it('offers the call from the World\'s Tools on a canvas with no room, and draws no dock', async () => {
    render(<CreationCanvas initialSurface="room" sessionId="session-actions-call-test" persistence="local" />);

    fireEvent.click(await screen.findByTestId('world-tools-button'));
    const call = within(screen.getByTestId('world-tools-menu')).getByRole('button', { name: 'Start call' });
    expect(call).toHaveAttribute('aria-disabled', 'true');
    expect(screen.getAllByRole('button', { name: 'Start call' })).toHaveLength(1);
    // Session actions live in the World's tools (and the composer's "+" sheet), not in the
    // board menu — that sheet is board errands only. A local canvas with no room still
    // draws the control inert rather than absent.
    expect(screen.queryByTestId('canvas-more-menu')).toBeNull();
    // The dock belongs to a RUNNING call. Nothing about an idle canvas may reserve the
    // band it occupies, which is the whole reason the dormant strip went.
    expect(screen.queryByRole('region', { name: 'Live session' })).toBeNull();
  });

  it('offers the same call, inert, from the command bar of a surface drawn on its own', () => {
    render(<OwnSurfaceCanvas sessionId="session-actions-own-call-test" />);
    expect(within(bar()).getByRole('button', { name: 'Start call' })).toBeDisabled();
  });

  /**
   * ONE DOOR. The collaborator roster's `+` and the Share button opened the same invite
   * panel — one decision with two controls, which is the exact failure the surface
   * registry was written to prevent, repeated on the other half of the same bar.
   */
  it('opens the invite panel from Share and from nowhere else', () => {
    render(<CreationCanvas initialSurface="room" sessionId="session-actions-share-door-test" persistence="local" />);

    const roster = openPeople();
    expect(within(roster).queryByRole('button', { name: 'Invite collaborator' })).toBeNull();

    const share = screen.getByRole('button', { name: 'Share' });
    expect(share).toHaveAttribute('aria-expanded', 'false');
    fireEvent.click(share);
    expect(screen.getByRole('dialog', { name: 'Invite collaborators' })).toBeInTheDocument();
    // The button reports the panel it owns, so nothing else has to explain where the
    // sheet came from.
    expect(screen.getByRole('button', { name: 'Share' })).toHaveAttribute('aria-expanded', 'true');
  });

  /** Acting from the sheet dismisses the sheet — a menu that stays open over the panel it
   *  just opened is a menu in the way. */
  it('closes the actions sheet when one of its session actions runs', () => {
    render(<CreationCanvas initialSurface="room" sessionId="session-actions-dismiss-test" persistence="local" />);
    fireEvent.click(screen.getByTestId('canvas-actions-trigger'));

    const sheet = screen.getByTestId('canvas-actions-sheet');
    fireEvent.click(within(sheet).getByRole('button', { name: 'View outcome metrics' }));

    expect(screen.queryByTestId('canvas-actions-sheet')).toBeNull();
    expect(screen.getByRole('complementary', { name: 'Session outcome metrics' })).toBeInTheDocument();
  });

  /**
   * THE WAY OUT OF A SHEET THAT MOSTLY DOES NOT CLOSE.
   *
   * Most of what the ••• sheet holds deliberately leaves it open — the view trough is
   * pressed repeatedly, and the connector selects are returned to — so a person who
   * opened it to change a line style had nothing in front of them that said "done", and
   * the button that would have closed it was underneath the sheet they were reading.
   * Both bar sheets carry the same header now, because it belongs to being a sheet.
   */
  it('closes the board sheet from its own header, and on Escape', async () => {
    render(<CreationCanvas initialSurface="room" sessionId="session-actions-sheet-close-test" persistence="local" />);

    const sheet = await openSessionMenu();
    // The close button names what it closes rather than saying "Close".
    fireEvent.click(within(sheet).getByRole('button', { name: 'Close More session actions' }));
    expect(screen.queryByTestId('canvas-more-menu')).toBeNull();

    // Escape leaves the sheet WITHOUT reaching the board's own Escape, which clears the
    // selection — one press must not be two undos.
    expect(await openSessionMenu()).toBeInTheDocument();
    fireEvent.keyDown(document, { key: 'Escape' });
    expect(screen.queryByTestId('canvas-more-menu')).toBeNull();

  });
});

describe('the board rail', () => {
  /**
   * MOVING AROUND THE BOARD IS NOT ON THE RAIL ANY MORE — and neither is the rail.
   *
   * Zoom, fit and arrange moved into the one command bar, which is where "what can I do
   * to this canvas" lives. "Add to canvas" used to float as a second, top-left toggle on
   * the rail — a second door onto the exact same picker the bar's own button already
   * opens — which is the split this seam exists to prevent, so that toggle is gone and
   * the bar's button is the ONE way in. The last thing on the rail was the phone's surface
   * switcher, and every surface is a place in the World now — so there is no
   * floating rail left at any width.
   */
  it('gives add-to-canvas to the bar over the World\'s ground and the view commands to the board menu, and keeps no floating rail', async () => {
    render(<CreationCanvas initialSurface="room" sessionId="board-rail-test" persistence="local" />);

    // ONE door onto the palette, and it is on the bar over the World's ground.
    const add = await screen.findAllByRole('button', { name: 'Add object' });
    expect(add).toHaveLength(1);
    expect(screen.getByTestId('world-object-bar')).toContainElement(add[0]);

    // MOVING THE VIEWPORT IS NOT A STAGE OF ANYTHING, so it cannot be captioned by the
    // arc — and a floating pill in the corner would have put "what can I do here" back
    // into two places, which is what the rail was deleted for. The commands are a section
    // of the ••• sheet, reached from the one group that names no stage.
    for (const name of ['Zoom in', 'Zoom out', 'Arrange canvas objects']) {
      expect(screen.queryByRole('button', { name })).toBeNull();
    }
    const tools = within(await openSessionMenu()).getByRole('group', { name: 'Canvas view controls' });
    for (const name of ['Zoom in', 'Zoom out', 'Arrange canvas objects']) {
      expect(within(tools).getByRole('button', { name })).toBeInTheDocument();
    }
    // Zoom is a control you press repeatedly. A sheet that closed under the second press
    // would be a sheet you cannot zoom with.
    fireEvent.click(within(tools).getByRole('button', { name: 'Zoom in' }));
    expect(screen.getByTestId('canvas-more-menu')).toBeInTheDocument();

    // WHAT IS LEFT WHERE THE RAIL WAS: nothing. There is no surface switcher at all —
    // every surface is a place in the World.
    expect(screen.queryByRole('group', { name: 'Canvas panels' })).toBeNull();
    expect(screen.queryByTestId('canvas-surface-strip')).toBeNull();
  });
});
