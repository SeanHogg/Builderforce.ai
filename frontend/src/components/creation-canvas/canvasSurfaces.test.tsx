import { beforeEach, describe, expect, it, vi } from 'vitest';
import { act, fireEvent, render, renderHook, screen, within } from '@testing-library/react';

// The copy IS the assertion here — a surface switcher whose entries are named
// "creationCanvas.surface.chat.label" tells nobody which surface they are on. One shared
// resolver, so this file cannot quietly drift from the one the app uses.
vi.mock('next-intl', async () => (await import('@/test/realCatalogTranslations'))
  .realCatalogIntlMock((await import('@/i18n/messages/en.json')).default as Record<string, unknown>));

import {
  boardCanvasSurfaces,
  CANVAS_SURFACES,
  CANVAS_SURFACE_STORAGE_KEY,
  canvasSurfaceDefinition,
  DEFAULT_CANVAS_SURFACE,
  readCanvasSurface,
  sanitizeCanvasSurface,
  writeCanvasSurface,
  type CanvasSurfaceId,
} from '@/lib/canvasSurfaces';
import {
  canvasComposerIntent,
  canvasComposerIntentIds,
  DEFAULT_CANVAS_COMPOSER_INTENT,
  offeredCanvasComposerIntents,
} from '@/lib/canvasComposerIntents';
import { CANVAS_PHASES, canvasPhaseStorageKey, surfacesForPhase } from '@/lib/canvasPhases';
import type { ReadinessNode } from '@/lib/canvasPhaseReadiness';
import { creationObjectSurface } from './creationObjectSurfaces';
import { useCanvasSurfaceState } from './hooks/useCanvasSurfaceState';
import { CanvasSurfaceRouter } from './CanvasSurfaceRouter';
import { CreationCanvas } from './CreationCanvas';

/**
 * The second extensibility axis: WHICH runtime the canvas mounts in its centre.
 *
 * These assert the two properties the seam exists to guarantee — that the decision has
 * exactly one owner, and that a surface which IS the conversation never puts a second
 * live transcript on screen beside it.
 */

describe('canvas surface registry', () => {
  beforeEach(() => { window.localStorage.clear(); });

  it('declares every surface exactly once, with a unique order', () => {
    const ids = CANVAS_SURFACES.map((def) => def.id);
    expect(new Set(ids).size).toBe(ids.length);
    expect(new Set(CANVAS_SURFACES.map((def) => def.order)).size).toBe(ids.length);
    // The board is the default, and it is the only surface that draws one.
    expect(canvasSurfaceDefinition(DEFAULT_CANVAS_SURFACE).showsBoard).toBe(true);
    expect(CANVAS_SURFACES.filter((def) => def.showsBoard).map((def) => def.id)).toEqual(['graph']);
    // "no flat board" and "no objects" are different questions, which is why the chrome
    // that asks them reads two flags. Only the board answers the second one statically:
    // the room's session is a read-only diorama until it is opened, and the open
    // projection reports itself by publishing its controls rather than by a flag here.
    expect(CANVAS_SURFACES.filter((def) => def.showsObjects).map((def) => def.id)).toEqual(['graph']);
  });

  /**
   * An object surface is a surface OF something, so it cannot be offered by a control that
   * has no object in hand, and cannot be restored on a reload that has forgotten which.
   * Both rules are the `scope` field, read rather than re-derived at each call site.
   */
  it('keeps object-scoped surfaces out of the rail and out of the stored preference', () => {
    const objectScoped = CANVAS_SURFACES.filter((def) => def.scope === 'object');
    // `world` belongs here for the same reason the other four do: it is the surface of ONE
    // `world` object, with that object's own camera and props. The list was pinned before
    // it existed, so the registry had grown a fifth object surface that this assertion
    // still called an error. `facilitate` is the sixth and arrived the same way — it runs
    // ONE `poll` in front of a room, with that poll's own join address and live tally.
    // `calendar` is the seventh and arrived the OTHER way: it was a board surface first,
    // and moved here when the month stopped being a mode and became an object.
    // `scene3d` is the eighth and arrived the way `calendar` did: it was the rail's "3D
    // space", forking on whether a `scene` object was bound. The board's projection moved
    // into the room, and what was left — the AI scene's generation panel — is the
    // surface of ONE object, entered from its card.
    // The properties BELOW are what this test is actually for; the list is the roll call.
    expect(objectScoped.map((def) => def.id)).toEqual(['page', 'play', 'site', 'timeline', 'world', 'scene3d', 'facilitate', 'calendar', 'form', 'model3d']);
    // None persists: a page cannot be reopened without knowing which page.
    expect(objectScoped.every((def) => !def.persist)).toBe(true);
    // None draws the board or its objects — each is about exactly one.
    expect(objectScoped.every((def) => !def.showsBoard && !def.showsObjects)).toBe(true);
    // `calendar` is NOT here, and its absence is the point. It shipped as a board
    // surface — a rail entry holding one month welded to one reading of one board — and a
    // rail entry is a MODE: you cannot have two, cannot put one beside another, and
    // cannot point one at the meetings, releases, holidays or connected accounts whose
    // dates already existed. The reading became a value on a `calendar` OBJECT, so the
    // month is entered from the card that IS it, like every other object surface.
    // `room` IS here, in the slot "3D space" used to hold, because it absorbed it: the
    // session is a thing placed IN the room and opened from there, so the rail offers
    // one spatial surface rather than two readings of the same board.
    // `ideas` sits straight after the board: it is the Idea stage of the arc, the list a
    // founder writes into before there is anything to meet about, run or measure.
    // `operate` (Run) and `launch` (Reach) are PRD 32's two compositions: each stands in
    // its phase's slot of the arc, so the switcher reads left to right as the method does.
    expect(boardCanvasSurfaces().map((def) => def.id)).toEqual(['chat', 'graph', 'ideas', 'knowledge', 'room', 'app', 'operate', 'insights', 'sessions', 'launch']);
  });

  /**
   * Operate and Launch are about the SESSION — what it runs, and the doors out of it —
   * so they are board surfaces like App: no card to enter them from, and a place a
   * builder chose to be, so coming back lands them in it.
   */
  it('registers Operate, Insights, Sessions and Launch as board-scoped places that persist', () => {
    for (const id of ['operate', 'insights', 'sessions', 'launch'] as const) {
      const def = canvasSurfaceDefinition(id);
      expect(def.id, id).toBe(id);
      expect(def.scope, id).toBe('board');
      expect(def.persist, id).toBe(true);
      expect(def.showsBoard, id).toBe(false);
      expect(def.showsObjects, id).toBe(false);
      expect(sanitizeCanvasSurface(id), id).toBe(id);
    }
    const orders = boardCanvasSurfaces().map((def) => def.order);
    expect(new Set(orders).size).toBe(orders.length);
  });

  /** Offered where they have something to show, and kept once offered (additive rule). */
  it('offers Operate from Run onward and Launch only at Reach', () => {
    const offering = (id: CanvasSurfaceId) => CANVAS_PHASES.filter((phase) => surfacesForPhase(phase).includes(id));
    expect(offering('operate')).toEqual(['run', 'measure', 'reach']);
    expect(offering('insights')).toEqual(['measure', 'reach']);
    expect(offering('sessions')).toEqual(['measure', 'reach']);
    expect(offering('launch')).toEqual(['reach']);
    // And App, since PRD 32, from Make: in Idea it could only invite building untested.
    expect(offering('app')).toEqual(['make', 'run', 'measure', 'reach']);
  });

  /**
   * THE COMPOSER IS A PROPERTY OF THE PAGE; ITS VERB IS A PROPERTY OF THE SURFACE.
   *
   * The scratchpad used to draw a text field of its own beside the canvas's one
   * composer — two boxes on one screen, both asking for a sentence, with nothing saying
   * which one Enter belonged to. A surface declares INTENTS now, and these are the two
   * properties that make that safe: every surface has at least one (there is nowhere on
   * this canvas where "ask Brain about this" has no answer), and only the surface that
   * actually creates something from a plain line declares a second.
   */
  it('gives every surface a composer verb, and only the scratchpad more than one', () => {
    for (const def of CANVAS_SURFACES) {
      expect(def.composerIntents.length, def.id).toBeGreaterThan(0);
      // Every declared id is a real registry entry — a typo here would render a button
      // labelled with a dotted catalog path.
      for (const id of def.composerIntents) expect(canvasComposerIntentIds()).toContain(id);
    }

    // The scratchpad LEADS with capture: on that surface a plain line is a card, not a
    // question. `ask` stays beside it, because asking Brain about your ideas is the
    // other half of what the list is for.
    expect(canvasSurfaceDefinition('ideas').composerIntents).toEqual(['captureIdea', 'ask']);
    // Everything else offers exactly one, which is what makes the segment disappear
    // there: a segmented control with one segment is a label wearing a control's chrome.
    for (const def of CANVAS_SURFACES) {
      if (def.id === 'ideas') continue;
      expect(def.composerIntents, def.id).toEqual(['ask']);
    }

    // The default verb is the one every surface has, so a surface whose whole offer is
    // filtered away still has a composer.
    expect(DEFAULT_CANVAS_COMPOSER_INTENT).toBe('ask');
    // A viewer who cannot edit is offered `ask` alone: a verb that creates a card is a
    // button whose only outcome would be a silent no. One filter, asked by the composer
    // and by the tests, so the two cannot disagree.
    expect(offeredCanvasComposerIntents(['captureIdea', 'ask'], false)).toEqual(['ask']);
    expect(offeredCanvasComposerIntents(['captureIdea', 'ask'], true)).toEqual(['captureIdea', 'ask']);
    expect(offeredCanvasComposerIntents([], true)).toEqual(['ask']);

    // Only `captureIdea` names a stage, and it names the one it IS — so its dot takes
    // `--stage-idea`, the same hue the rail and the bar's first group already use.
    expect(canvasComposerIntent('captureIdea').stage).toBe('idea');
    expect(canvasComposerIntent('ask').stage).toBeUndefined();
  });

  /**
   * `app` is the first surface that is about the SESSION rather than one card, and the
   * only board surface that draws neither the board nor its objects. Asserted here
   * because those two facts together are exactly what would tempt a later reader to
   * "tidy" it into the object-scoped group beside `play` — where it would need a card to
   * be entered from, which an application spread across three of them does not have.
   */
  it('scopes the app surface to the board and persists it as a place', () => {
    const app = canvasSurfaceDefinition('app');
    expect(app.scope).toBe('board');
    expect(app.showsBoard).toBe(false);
    expect(app.showsObjects).toBe(false);
    expect(app.brainIsSurface).toBe(false);
    // A builder iterating on a running app chose to be there; unlike 3D it is not a
    // reading of the board they were already on, so coming back lands them in it.
    expect(app.persist).toBe(true);
    expect(sanitizeCanvasSurface('app')).toBe('app');
  });

  /** The join between the two axes: a kind declares the surface that authors it. */
  it('sends each medium to the runtime that can draw its axis, and nothing else', () => {
    expect(creationObjectSurface('resume')).toBe('page');
    expect(creationObjectSurface('prd')).toBe('page');
    expect(creationObjectSurface('game')).toBe('play');
    expect(creationObjectSurface('video')).toBe('timeline');
    expect(creationObjectSurface('voice')).toBe('timeline');
    // A site is pages AND a width — two axes a single sheet does not have, which is why
    // it is not folded into `page` however much both of them are "a document".
    expect(creationObjectSurface('website')).toBe('site');
    // A month with an hour grid and a detail panel does not fit a ~340px card, so the
    // card previews it and this opens it. Same promotion as the four above.
    expect(creationObjectSurface('calendar')).toBe('calendar');
    expect(creationObjectSurface('form')).toBe('form');
    // A 3D model has an axis a card cannot draw (the turn); a 2D drawing's whole axis,
    // the sheet, fits the card — so only one of the two opens a surface.
    expect(creationObjectSurface('model3d')).toBe('model3d');
    expect(creationObjectSurface('cad')).toBeNull();
    expect(creationObjectSurface('prototype')).toBe('site');
    expect(creationObjectSurface('document')).toBe('page');
    // A card IS the whole object for most kinds, and should stay that way.
    expect(creationObjectSurface('task')).toBeNull();
    expect(creationObjectSurface('sticky')).toBeNull();
    // Every declared target is a real, object-scoped surface.
    for (const def of CANVAS_SURFACES) {
      if (def.scope !== 'object') continue;
      expect(boardCanvasSurfaces().some((board) => board.id === def.id)).toBe(false);
    }
  });

  it('degrades an unknown surface to the board rather than to a blank centre', () => {
    // A string that is NOT a declared surface. This used to be 'timeline', which was
    // then promoted to a real object-scoped surface — so the assertion quietly started
    // testing that a valid id sanitizes to itself, which is the opposite of the rule.
    // Every id here must stay one the registry can never declare.
    expect(sanitizeCanvasSurface('not-a-surface')).toBe(DEFAULT_CANVAS_SURFACE);
    expect(sanitizeCanvasSurface(null)).toBe(DEFAULT_CANVAS_SURFACE);
    expect(canvasSurfaceDefinition('nope' as 'graph').id).toBe(DEFAULT_CANVAS_SURFACE);
    // …and a surface that IS declared survives, so the guard above cannot pass by
    // sanitizing everything to the board.
    expect(sanitizeCanvasSurface('timeline')).toBe('timeline');
  });

  /**
   * A place is remembered; a PROJECTION of the board you were already on is not. Coming
   * back to a canvas silently rotated into 3D reads as a bug, and the rule lives in the
   * registry so no call site has to know which surfaces are which.
   */
  it('remembers a surface the visitor chose and forgets one they only looked through', () => {
    writeCanvasSurface('chat');
    expect(window.localStorage.getItem(CANVAS_SURFACE_STORAGE_KEY)).toBe('chat');
    expect(readCanvasSurface()).toBe('chat');

    writeCanvasSurface('room');
    // Unwritten, so the last PLACE survives rather than being overwritten by a moment.
    expect(window.localStorage.getItem(CANVAS_SURFACE_STORAGE_KEY)).toBe('chat');

    window.localStorage.setItem(CANVAS_SURFACE_STORAGE_KEY, 'room');
    expect(readCanvasSurface()).toBe(DEFAULT_CANVAS_SURFACE);
  });
});

describe('CanvasSurfaceRouter', () => {
  it('mounts the surface for the active id and nothing at all for the board', () => {
    const surfaces = { chat: <p>conversation</p>, room: <p>space</p> };
    const { container, rerender } = render(<CanvasSurfaceRouter surface="chat" surfaces={surfaces} />);
    expect(container.textContent).toBe('conversation');

    rerender(<CanvasSurfaceRouter surface="room" surfaces={surfaces} />);
    expect(container.textContent).toBe('space');

    // The board is the React Flow tree the host always renders; there is nothing to
    // put on top of it, so the router contributes nothing rather than an empty shell.
    rerender(<CanvasSurfaceRouter surface="graph" surfaces={surfaces} />);
    expect(container.textContent).toBe('');
  });

  it('falls back to the board when a declared surface has no runtime yet', () => {
    const { container } = render(<CanvasSurfaceRouter surface="room" surfaces={{ chat: <p>conversation</p> }} />);
    expect(container.textContent).toBe('');
  });
});

describe('the chat surface on the canvas', () => {
  beforeEach(() => { window.localStorage.clear(); });

  /**
   * The surface switcher, and the ONE way these tests reach a surface button.
   *
   * `screen.getAllByRole('button', { name })` computes an accessible name for every
   * button in the document, and a mounted canvas has the whole palette in it — measured
   * at 7–10s per test that used it, and 16s for the one below that called it twelve
   * times, against a 60s ceiling. Scoping to the group the switcher already declares
   * turns each of those into a handful of nodes: same control, same assertion, ~10x less
   * work. (`puts the surface decision in the session header` is what proves the buttons
   * are in this group and nowhere else, so scoping here asserts nothing away.)
   */
  const switcher = () => screen.getByRole('group', { name: 'Canvas view' });
  const surfaceButton = (name: string) => within(switcher()).getByRole('button', { name });

  /**
   * The whole point of the placement: chat is the canvas with the board stood down, not
   * a second product. So exactly ONE transcript is on screen — the edge dock stands down
   * rather than narrating the same conversation twice — and the board is one press away
   * with a live count of what the conversation has already put on it.
   */
  it('replaces the board with the conversation and keeps exactly one transcript', () => {
    render(<CreationCanvas sessionId="surface-chat-test" persistence="local" />);
    const board = () => document.querySelector<HTMLElement>('[data-view]')!;

    expect(board()).toHaveAttribute('data-view', 'graph');
    expect(screen.getByRole('log', { name: 'Brain chat history' })).toBeInTheDocument();

    fireEvent.click(surfaceButton('Chat'));

    expect(board()).toHaveAttribute('data-view', 'chat');
    const surface = screen.getByTestId('canvas-chat-surface');
    // One transcript, and it is the one inside the surface.
    const transcripts = screen.getAllByRole('log', { name: 'Brain chat history' });
    expect(transcripts).toHaveLength(1);
    expect(surface).toContainElement(transcripts[0]!);
    // ONE prompt, docked as the surface's footer — the same canvas composer, not a second one.
    expect(screen.getAllByTestId('canvas-composer')).toHaveLength(1);
    expect(within(surface).getByTestId('canvas-composer')).toBeInTheDocument();
  });

  /**
   * The control that offers to move the conversation into the Brain Object reads the
   * active surface, so it stands down when there is no board on screen to move it into.
   * It used to infer that from whether a 3D scene was publishing commands — an answer
   * that was only accidentally right, and wrong the moment a second boardless surface
   * existed.
   */
  it('stops offering to move the conversation into an Object that is not on screen', () => {
    render(<CreationCanvas sessionId="surface-chat-placement-test" persistence="local" />);
    // The control is a row in the Brain surface's "more" menu, so the menu is opened
    // before each look. Trigger by its LABEL and the row by its text — not by role+name:
    // a role query builds an accessible name for every button on a mounted canvas and
    // once cost 9.8s of the file's runtime on its own.
    const moveIntoObject = () => {
      const trigger = screen.getByLabelText('More Brain options');
      if (trigger.getAttribute('aria-expanded') !== 'true') fireEvent.click(trigger);
      return screen.queryByText('Show the chat in the Brain object');
    };
    expect(moveIntoObject()).toBeInTheDocument();

    fireEvent.click(surfaceButton('Chat'));
    expect(moveIntoObject()).not.toBeInTheDocument();
  });

  it('hands the board back from inside the conversation, and remembers the choice', () => {
    render(<CreationCanvas sessionId="surface-chat-return-test" persistence="local" />);

    fireEvent.click(surfaceButton('Chat'));
    expect(window.localStorage.getItem(CANVAS_SURFACE_STORAGE_KEY)).toBe('chat');

    const surface = screen.getByTestId('canvas-chat-surface');
    fireEvent.click(within(surface).getByRole('button', { name: /Open the board/ }));

    expect(document.querySelector('[data-view]')).toHaveAttribute('data-view', 'graph');
    expect(screen.queryByTestId('canvas-chat-surface')).not.toBeInTheDocument();
    expect(window.localStorage.getItem(CANVAS_SURFACE_STORAGE_KEY)).toBe('graph');
  });

  /**
   * The switcher lists BOARD surfaces. If an object surface leaked into it, pressing it
   * with nothing selected would open a runtime with no object — a screen showing nothing.
   */
  it('never offers an object surface on the switcher', () => {
    render(<CreationCanvas sessionId="surface-rail-scope-test" persistence="local" />);
    // The switcher's WHOLE contents, in one read, rather than four name-filtered scans
    // of the entire canvas. Stronger as well as cheaper: an object surface leaking in
    // fails here whatever it is called. Not pinned to `boardCanvasSurfaces().length`
    // any more — a session's own phase (`lib/canvasPhases.ts`) narrows the offer, and a
    // fresh canvas opens at its frontier, Idea (nothing is on the board yet), which offers
    // neither Insights nor — since PRD 32 — App: there is nothing to build before an idea.
    // Room IS offered from Idea — unlike Insights it is legible with one person in it,
    // and gating a meeting by which stage a board says it is in would be the wrong rule.
    // Knowledge (PRD 38) is offered from Idea too: reviewing a folder is how an idea is read.
    const offered = within(switcher()).getAllByRole('button').map((button) => button.textContent);
    expect(offered).toEqual(['Chat', 'Ideas', 'Knowledge']);
    expect(within(screen.getByTestId('stage-toolbar')).getByRole('tab', { name: 'Board' })).toBeVisible();
  });

  /**
   * WHERE the decision is made, not just that it can be. The three surfaces used to render
   * as unlabelled `ControlButton`s inside React Flow's zoom rail, at the same size and
   * weight as zoom-in and fit-view, which is why nobody found them. They now sit in the
   * session header as one named group with drawn labels.
   *
   * The assertions are on placement rather than on class names: a rule that reads "not
   * inside the rail" is what a future refactor has to keep true, and a hashed CSS-module
   * class is not.
   */
  it('puts the surface decision in the session header, not on the zoom rail', () => {
    render(<CreationCanvas sessionId="surface-placement-test" persistence="local" />);

    const group = screen.getByRole('group', { name: 'Canvas view' });
    for (const name of ['Chat']) {
      const button = within(group).getByRole('button', { name });
      // The label is DRAWN, not only announced — the whole defect was three glyphs that
      // said nothing about which one was a conversation.
      expect(button).toHaveTextContent(name);
      // …and never inside React Flow's own control rail.
      expect(button.closest('.react-flow__controls')).toBeNull();
    }
    // The rail keeps what it is actually for. If this ever finds a surface button again,
    // the switcher has been duplicated rather than moved.
    const rail = document.querySelector('.react-flow__controls');
    for (const name of ['Chat', 'Room']) {
      expect(rail && within(rail as HTMLElement).queryByRole('button', { name })).toBeFalsy();
    }
  });

  /**
   * The whole vertical slice for an object-scoped runtime: add the object, open it at full
   * size from its details panel, and get the board back. The button is not wired per kind
   * — it reads `creationObjectSurface`, which is why one control opens all three runtimes.
   */
  it('opens an object at full size from its details panel, and hands the board back', () => {
    render(<CreationCanvas sessionId="surface-page-open-test" persistence="local" />);
    const board = () => document.querySelector<HTMLElement>('[data-view]')!;

    // Adding selects, which is what opens the details panel the control lives in.
    // The seeded board's own cards draw the SAME control on their own header now
    // (it is no longer panel-only), so this scopes to the panel deliberately.
    fireEvent.click(screen.getByRole('button', { name: 'Add to the board' }));
    fireEvent.click(screen.getByTestId('canvas-picker-resume'));
    const panel = screen.getByRole('dialog', { name: /Everything/ });
    const open = within(panel).getByTestId('open-page-surface');
    expect(open).toHaveAccessibleName('Open as a page');

    fireEvent.click(open);
    expect(board()).toHaveAttribute('data-view', 'page');
    const surface = screen.getByTestId('canvas-page-surface');
    // The medium is named beside the object, so the surface says what it is.
    expect(within(surface).getByText('Page')).toBeInTheDocument();

    fireEvent.click(within(surface).getByRole('button', { name: 'Back to the board' }));
    expect(board()).toHaveAttribute('data-view', 'graph');
    expect(screen.queryByTestId('canvas-page-surface')).not.toBeInTheDocument();
    // An object surface is never remembered — it cannot be restored without its object.
    expect(window.localStorage.getItem(CANVAS_SURFACE_STORAGE_KEY)).not.toBe('page');
  });

  /**
   * The calendar's whole vertical slice, and the point of the change that made it one.
   *
   * It used to be a rail MODE: pressing "Calendar" replaced the board with one month of
   * one hardcoded reading. It is a card now — so a board can hold several, each bound to
   * its own source — and the month opens at full size from the card, through the same
   * control that opens a page, a build and an edit.
   */
  it('adds a calendar as a card and opens the month from it', () => {
    render(<CreationCanvas sessionId="surface-calendar-open-test" persistence="local" />);
    const board = () => document.querySelector<HTMLElement>('[data-view]')!;

    // Not in the rail — that is the modality this replaced.
    expect(within(switcher()).queryByRole('button', { name: 'Calendar' })).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Add to the board' }));
    fireEvent.click(screen.getByTestId('canvas-picker-calendar'));
    // The card draws the month itself, at card size, from the same component the
    // surface mounts — so a board-bound calendar is readable without opening anything.
    const card = screen.getByTestId('canvas-node-calendar');
    const cardCalendar = within(card).getByTestId('calendar-card');
    // The grain, not the month name: a fixture asserting "August 2026" passes for
    // thirty-one days and then reports a bug that is only the calendar being a calendar.
    expect(cardCalendar).toHaveAttribute('data-view', 'month');
    // By text, not by role: a React Flow node body is not in the accessibility tree in
    // this environment, so a role query here asserts the harness rather than the card.
    expect(within(cardCalendar).getByText('Today')).toBeInTheDocument();

    const panel = screen.getByRole('dialog', { name: /Everything/ });
    const open = within(panel).getByTestId('open-calendar-surface');
    expect(open).toHaveAccessibleName('Open the calendar');

    fireEvent.click(open);
    expect(board()).toHaveAttribute('data-view', 'calendar');
    const surface = screen.getByTestId('canvas-calendar-surface');
    // The grains a card has no room for arrive with the room.
    const full = within(surface).getByTestId('calendar-full');
    for (const grain of ['Day', 'Week', 'Month']) {
      expect(within(full).getByRole('button', { name: grain })).toBeInTheDocument();
    }
    // …and the card's own reading never offered them.
    expect(within(cardCalendar).queryByText('Week')).not.toBeInTheDocument();

    fireEvent.click(within(surface).getByRole('button', { name: 'Back to the board' }));
    expect(board()).toHaveAttribute('data-view', 'graph');
    // An object surface is never remembered — it cannot be restored without its object.
    expect(window.localStorage.getItem(CANVAS_SURFACE_STORAGE_KEY)).not.toBe('calendar');
  });

  /**
   * A card is the whole object for most kinds. Offering "open at full size" on a task
   * would promise a runtime that does not exist, so the control renders nothing.
   */
  it('offers no full-size surface for a kind whose card is the whole object', () => {
    render(<CreationCanvas sessionId="surface-no-open-test" persistence="local" />);
    fireEvent.click(screen.getByRole('button', { name: 'Add to the board' }));
    fireEvent.click(screen.getByTestId('canvas-picker-task'));
    // Scoped to the task's OWN object panel and its OWN card — other seeded
    // objects on this board (a website among them) draw this control on their
    // own header now, which is not what this assertion is about.
    const panel = screen.getByRole('dialog', { name: /Everything/ });
    expect(within(panel).queryByTestId('open-page-surface')).not.toBeInTheDocument();
    expect(within(panel).queryByTestId('open-play-surface')).not.toBeInTheDocument();
    expect(within(panel).queryByTestId('open-site-surface')).not.toBeInTheDocument();
    expect(within(panel).queryByTestId('open-timeline-surface')).not.toBeInTheDocument();
    const taskCard = screen.getByTestId('canvas-node-task');
    expect(within(taskCard).queryByTestId('open-page-surface')).not.toBeInTheDocument();
    expect(within(taskCard).queryByTestId('open-play-surface')).not.toBeInTheDocument();
    expect(within(taskCard).queryByTestId('open-site-surface')).not.toBeInTheDocument();
    expect(within(taskCard).queryByTestId('open-timeline-surface')).not.toBeInTheDocument();
  });

  /**
   * The site runtime end to end. Its own axis is the WIDTH — the one thing a 455px card
   * could never offer — so the surface is only worth having if that control is real and
   * if changing it does not quietly re-author the object the author designed at desktop.
   */
  it('opens a site at a width the reader picks, without re-authoring the object', () => {
    render(<CreationCanvas sessionId="surface-site-open-test" persistence="local" />);
    const board = () => document.querySelector<HTMLElement>('[data-view]')!;

    // Scoped to the object panel — the seeded board already carries its own
    // website card, which draws this same control on its own header now.
    fireEvent.click(screen.getByRole('button', { name: 'Add to the board' }));
    fireEvent.click(screen.getByTestId('canvas-picker-website'));
    const panel = screen.getByRole('dialog', { name: /Everything/ });
    const open = within(panel).getByTestId('open-site-surface');
    expect(open).toHaveAccessibleName('Open the site');

    fireEvent.click(open);
    expect(board()).toHaveAttribute('data-view', 'site');
    const surface = screen.getByTestId('canvas-site-surface');
    expect(within(surface).getByText('Site')).toBeInTheDocument();

    // The width starts at what the object IS, and the reader can move it.
    const stage = surface.querySelector<HTMLElement>('[data-viewport]')!;
    expect(stage).toHaveAttribute('data-viewport', 'desktop');
    fireEvent.click(within(surface).getByRole('button', { name: 'Phone' }));
    expect(surface.querySelector('[data-viewport]')).toHaveAttribute('data-viewport', 'mobile');

    // Looking is not authoring: the object's own viewport is untouched, so the board
    // preview and any export still draw the site the author designed.
    fireEvent.click(within(surface).getByRole('button', { name: 'Back to the board' }));
    expect(board()).toHaveAttribute('data-view', 'graph');
    fireEvent.click(within(screen.getByRole('dialog', { name: /Everything/ })).getByTestId('open-site-surface'));
    expect(screen.getByTestId('canvas-site-surface').querySelector('[data-viewport]'))
      .toHaveAttribute('data-viewport', 'desktop');
  });

  /**
   * One decision, one control. Pressing the lit surface returns to the board, which is
   * what preserves the toggle behaviour the 3D command has always had without the
   * registry needing to know that 3D is special.
   */
  it('lets exactly one surface be lit, and returns to the board when it is pressed again', () => {
    render(<CreationCanvas sessionId="surface-switcher-test" persistence="local" />);
    const toolbar = screen.getByTestId('stage-toolbar');
    const selected = () => within(toolbar).queryAllByRole('tab', { selected: true });
    const pressed = () => within(switcher()).queryAllByRole('button', { pressed: true });
    const board = within(toolbar).getByRole('tab', { name: 'Board' });
    const chat = surfaceButton('Chat');

    expect(selected()).toEqual([board]);
    expect(pressed()).toEqual([]);
    fireEvent.click(chat);
    expect(selected()).toEqual([]);
    expect(pressed()).toEqual([chat]);
    fireEvent.click(chat);
    expect(selected()).toEqual([board]);
    expect(pressed()).toEqual([]);
  });
});

/**
 * The phase half of `useCanvasSurfaceState` (PRD 32 · W2): a choice made THIS session wins,
 * then the choice remembered for THIS canvas, then the board's frontier — never a global
 * default, and never another canvas's choice.
 */
describe('useCanvasSurfaceState', () => {
  beforeEach(() => { window.localStorage.clear(); });

  // Boards whose frontier is each phase used below — readiness is derived from the nodes.
  const ideaCard = { id: 'i', data: { kind: 'idea', title: 'Dog walking for towers' } };
  const appCard = { id: 'b', data: { kind: 'build', title: 'App', localAppKey: 'key-b', modality: 'designer' } };
  const liveCard = { id: 'd', data: { kind: 'deployment', title: 'Production', url: 'https://dogs.example' } };
  const BOARDS: Record<'idea' | 'make' | 'measure', ReadinessNode[]> = {
    idea: [],
    make: [ideaCard],
    measure: [ideaCard, appCard, liveCard],
  };

  const mount = (sessionId: string, nodes: readonly ReadinessNode[]) => renderHook(
    (props: { sessionId: string; nodes: readonly ReadinessNode[] }) => useCanvasSurfaceState({ initialModelComparisonIds: [], initialSurface: undefined, ...props }),
    { initialProps: { sessionId, nodes } },
  );

  it('uses an explicit object origin from the board and clears the target and origin on exit', () => {
    const { result } = mount('object-origin', BOARDS.idea);
    const { setSurface } = result.current;
    expect(result.current.surface).toBe('graph');

    act(() => { setSurface('page', 'page-card', 'knowledge'); });
    expect(result.current).toMatchObject({ surface: 'page', surfaceTarget: 'page-card', surfaceOrigin: 'knowledge' });
    expect(result.current.setSurface).toBe(setSurface);

    act(() => { result.current.exitSurface(); });
    expect(result.current).toMatchObject({ surface: 'knowledge', surfaceTarget: null, surfaceOrigin: null });
  });

  it('opens at the frontier when nothing is remembered for this canvas', () => {
    const { result } = mount('fresh', BOARDS.measure);
    expect(result.current.phase).toBe('measure');
    expect(result.current.phaseReadiness.frontier).toBe('measure');
    expect(result.current.phaseReadiness.byPhase.measure.ready).toBe(true);
  });

  it('opens an empty board in Idea', () => {
    expect(mount('empty', BOARDS.idea).result.current.phase).toBe('idea');
  });

  it('follows the frontier only while the board is still loading', () => {
    const { result, rerender } = mount('moving', BOARDS.idea);
    expect(result.current.phase).toBe('idea');
    rerender({ sessionId: 'moving', nodes: BOARDS.make });
    expect(result.current.phase).toBe('make');
  });

  it('settles at the frontier the board LOADED with, and never moves the reader after that', () => {
    const { result, rerender } = mount('settled', BOARDS.make);
    act(() => { result.current.settleLoadedPhase(BOARDS.make); });
    expect(result.current.phase).toBe('make');
    // Work in Make finishes: an app and a live deployment land. The phase stays put —
    // the path card offers the next one instead.
    rerender({ sessionId: 'settled', nodes: BOARDS.measure });
    expect(result.current.phase).toBe('make');
    expect(result.current.phaseReadiness.frontier).toBe('measure');
  });

  it('settles once per canvas — a later load report does not move it', () => {
    const { result } = mount('once', BOARDS.idea);
    act(() => { result.current.settleLoadedPhase(BOARDS.make); });
    act(() => { result.current.settleLoadedPhase(BOARDS.measure); });
    expect(result.current.phase).toBe('make');
  });

  it('a settled frontier never carries into another canvas', () => {
    const { result, rerender } = mount('settle-a', BOARDS.make);
    act(() => { result.current.settleLoadedPhase(BOARDS.make); });
    rerender({ sessionId: 'settle-b', nodes: BOARDS.measure });
    expect(result.current.phase).toBe('measure');
  });

  it('a remembered choice still beats the settled frontier', () => {
    window.localStorage.setItem(canvasPhaseStorageKey('both'), 'reach');
    const { result } = mount('both', BOARDS.make);
    act(() => { result.current.settleLoadedPhase(BOARDS.make); });
    expect(result.current.phase).toBe('reach');
  });

  it('hands back the same readiness object when a change leaves the signals alone', () => {
    const { result, rerender } = mount('drag', BOARDS.make);
    const before = result.current.phaseReadiness;
    // A drag: new node objects, same facts.
    rerender({ sessionId: 'drag', nodes: [{ ...ideaCard }] });
    expect(result.current.phaseReadiness).toBe(before);
  });

  it('prefers the phase remembered for this canvas over the frontier', () => {
    window.localStorage.setItem(canvasPhaseStorageKey('remembered'), 'reach');
    expect(mount('remembered', BOARDS.idea).result.current.phase).toBe('reach');
  });

  it('ignores the legacy global key', () => {
    window.localStorage.setItem('builderforce:create:phase', 'reach');
    expect(mount('legacy', BOARDS.make).result.current.phase).toBe('make');
  });

  it('remembers a choice per canvas, and never carries it into another canvas', () => {
    const { result, rerender } = mount('canvas-a', BOARDS.idea);
    act(() => { result.current.setPhase('run'); });
    expect(result.current.phase).toBe('run');
    expect(window.localStorage.getItem(canvasPhaseStorageKey('canvas-a'))).toBe('run');

    // An embedding host swapping canvases in place.
    rerender({ sessionId: 'canvas-b', nodes: BOARDS.make });
    expect(result.current.phase).toBe('make');
  });

  it('regression: selecting a stage opens that stage’s default view (idea board, make preview, run runs, measure insights, reach board)', () => {
    window.localStorage.setItem(canvasPhaseStorageKey('narrow'), 'make');
    const { result } = mount('narrow', BOARDS.idea);
    act(() => { result.current.setSurface('app'); });
    expect(result.current.surface).toBe('app');
    // Make → Run opens Runs (the operate surface), where it used to leave the app open.
    act(() => { result.current.setPhase('run'); });
    expect(result.current.surface).toBe('operate');
    act(() => { result.current.setPhase('measure'); });
    expect(result.current.surface).toBe('insights');
    act(() => { result.current.setPhase('make'); });
    expect(result.current.surface).toBe('app');
    // Idea and Reach open the board — never a surface the phase does not offer.
    act(() => { result.current.setPhase('idea'); });
    expect(result.current.surface).toBe('graph');
    act(() => { result.current.setPhase('reach'); });
    expect(result.current.surface).toBe('graph');
  });
});
