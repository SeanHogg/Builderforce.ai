/**
 * Canvas surfaces — which RUNTIME the creation canvas mounts in its centre.
 *
 * ── THE AXIS THIS ADDS ───────────────────────────────────────────────────────────
 * The canvas already had one first-class extensibility hook: the object KIND, declared
 * once as spec data (`specObjects.ts`) so a new kind is an entry, never a render branch.
 * That axis answers "what is this thing?". It never answered "how is this board read?",
 * and the board only ever had one answer — a node graph — with 3D bolted on as a boolean
 * beside it.
 *
 * A node graph is the right metaphor for an idea, a system or a plan. It is the WRONG
 * metaphor for a conversation, and it will be the wrong metaphor for a podcast (time is
 * the axis), a resume (a page is the axis) or a playable build. Those need a different
 * centre, not a different node.
 *
 * So `CanvasSurfaceId` is the second axis, and it is spec DATA for the same reason kinds
 * are: adding one is an entry here plus a ReactNode handed to `CanvasSurfaceRouter`. The
 * host never learns a surface's name, and no consumer re-derives "does this surface have
 * a board?" from an id comparison — it reads the flag.
 *
 * ── WHY THE 3D BOOLEAN MOVED IN HERE ─────────────────────────────────────────────
 * `useCanvasThreeD` keeps a flat-or-3D boolean for the three OTHER spatial canvases
 * (`WorkspaceCanvas`, `pm/DependencyGraph`, `insights/ValueStreamGraph`), and
 * still does. On the creation canvas that boolean was a second answer to the question
 * this registry now owns: two states, two controls, and a `threeD.active ? '3d' : 'flat'`
 * ternary that a third surface could not extend. The creation canvas therefore derives
 * 3D from the surface instead of holding its own copy — one state, one control on the
 * rail, one `data-view` attribute the stylesheet keys on. The depth projection itself
 * later stopped being a rail entry: it is the SESSION, a thing placed in the `room`.
 *
 * ── ADDING A SURFACE ─────────────────────────────────────────────────────────────
 *   1. an entry in `CANVAS_SURFACES` below, including its `composerIntents`,
 *   2. `creationCanvas.surface.<id>.label` in ALL FIVE catalogs (its World place and panel title),
 *   3. the ReactNode in the host's `surfaces` map (see `CanvasSurfaceRouter`),
 *   4. for a board surface, its landmark in the World (`SURFACE_LANDMARKS`), the place it opens from.
 * Nothing else branches: the World's places, the stylesheet, the Brain placement, the composer's
 * verb and the stored preference all read the flags.
 */

import type { CanvasComposerIntentId } from './canvasComposerIntents';

export type CanvasSurfaceId = 'chat' | 'graph' | 'ideas' | 'knowledge' | 'scene3d' | 'app' | 'operate' | 'insights' | 'sessions' | 'launch' | 'room' | 'calendar' | 'form' | 'page' | 'play' | 'site' | 'timeline' | 'world' | 'facilitate' | 'model3d';

/**
 * What a surface is ABOUT.
 *
 * `board` surfaces read the whole session — the graph, the space, the conversation — and
 * you open one from its place in the World with nothing selected.
 *
 * `object` surfaces read ONE object at full size, because a resume, a playable build and a
 * multi-track edit are all things a ~340px card can only preview. They are entered FROM an
 * object and are meaningless without one, which is why they are never a place of their
 * own in the World and why losing their target returns you to the board.
 */
export type CanvasSurfaceScope = 'board' | 'object';

export interface CanvasSurfaceDef {
  id: CanvasSurfaceId;
  scope: CanvasSurfaceScope;
  /** Order on the command rail and the phone-sized action stack. */
  order: number;
  /**
   * Whether the flat React Flow board is what the user is reading. False means a
   * surface has taken the centre over, which is what the stylesheet suppresses the
   * viewport, the palette and the remote cursors from — and what hides the
   * pan-vs-marquee choice, since there is no flat pane left to make it about.
   */
  showsBoard: boolean;
  /**
   * Whether this canvas's OBJECTS are on screen at all. Distinct from `showsBoard`:
   * a surface can draw every object without drawing the flat board, so the two
   * questions have different answers and the chrome that asks them is different chrome.
   * The room's OPEN session is the one case this static flag cannot answer — the
   * projection publishes its `Canvas3DControls` while it is up, and the host reads
   * that as the live answer (see the `room` entry).
   * This is the one the selection toolbar and the large-session notice read — floating
   * "6 selected · Align · Frame" over a conversation that has no objects on it is a
   * toolbar for something the reader cannot see.
   */
  showsObjects: boolean;
  /**
   * Whether Brain IS this surface rather than a panel beside it. The canvas allows
   * exactly ONE live transcript on screen, so a surface that renders the conversation
   * itself is also what suppresses the edge dock and its launcher — the consumer reads
   * this instead of asking `surface === 'chat'` in three places.
   */
  brainIsSurface: boolean;
  /**
   * Whether the choice survives a reload. A surface is a place the user chose to work
   * (`chat` is a front door, not a mode); a PROJECTION of the board they were already
   * on is not — coming back to a canvas silently rotated into 3D reads as a bug, so
   * the room, and the session it opens, are entered deliberately every time.
   */
  persist: boolean;
  /**
   * Whether the surface carries the phase's path itself, so the chrome's path card
   * stands down there. The Room shows an unready phase as a SIGN STATION in its scene —
   * the room's version of the path card — and a second copy floating over the scene
   * only covered its toolbar and its list. Absent means the chrome card is shown.
   */
  phasePathInScene?: true;
  /**
   * The World's own 3D reading this surface IS: opening it turns the World itself to that reading (interactive in 3D), never a
   * panel over it. Absent ⇒ the surface opens in the World's ONE object panel. See `canvasWorldOpening`.
   */
  worldReading?: 'room' | 'knowledge';
  /**
   * What a plain line typed into the ONE composer MEANS on this surface, in offer
   * order — the FIRST is this surface's default verb.
   *
   * ── WHY A SURFACE DECLARES A VERB AND NOT AN INPUT ─────────────────────────────
   * The scratchpad used to draw a text field of its own, so `/create` on the Ideas
   * surface carried TWO boxes asking for a sentence, eight hundred pixels apart,
   * with nothing saying which one the Enter key belonged to. A surface does not want
   * its own composer; it wants a meaning for the composer that is already on screen.
   * `CanvasComposer` reads this and draws the list as its leading segment — and only
   * when there are two or more, because one segment is a label pretending to be a
   * choice.
   *
   * Every surface carries at least `ask`: there is nowhere on this canvas where
   * "ask Brain about this" has no answer. See `lib/canvasComposerIntents.ts`.
   */
  composerIntents: readonly CanvasComposerIntentId[];
  /**
   * The fixed next steps the ONE composer offers on this surface once a conversation has
   * started — chips above an empty box that SEED it, never send it. Keys under
   * `creationCanvas.nextSteps.<surface>.<key>.{label,prompt}`. Absent ⇒ the canvas
   * phase's own starters (`PHASE_STARTERS`). A fixed list on purpose: suggesting costs no
   * model call. See `lib/composerNextSteps.ts`.
   */
  composerNextSteps?: readonly string[];
}

/** Declaration order is display order; `order` is what consumers sort on. */
export const CANVAS_SURFACES: readonly CanvasSurfaceDef[] = [
  // Chat first: it is the zero-object case of the canvas and the surface a visitor
  // arriving from any other assistant already knows how to use.
  { id: 'chat', scope: 'board', order: 0, showsBoard: false, showsObjects: false, brainIsSurface: true, persist: true, composerIntents: ['ask'] },
  { id: 'graph', scope: 'board', order: 1, showsBoard: true, showsObjects: true, brainIsSurface: false, persist: true, composerIntents: ['ask'] },
  // THE SCRATCHPAD — every idea on this board, as a list you write into and track.
  //
  // Board-scoped for the reason `insights` is: "all my ideas" is about the whole session,
  // so there is no card to enter it from. It sits straight after the board because it is
  // the Idea stage of the arc — the thing a founder does BEFORE there is anything to meet
  // about, run or measure. It does not draw the board or its objects: it is a reading of
  // the `idea` cards (newest first, grouped by stage, the untested ones called out), and a
  // floating "Align · Frame" toolbar over a list would be chrome for something not there.
  //
  // It PERSISTS, unlike the room: a scratchpad is a place somebody chose to keep writing
  // in, and coming back tomorrow to the list you left is the point of writing it down.
  //
  // ITS COMPOSER CAPTURES. The scratchpad is the one surface where a plain line is not
  // a question — it is a card — so it leads with `captureIdea` and keeps `ask` beside
  // it. That pair is what retired `IdeaCaptureForm`: the verb moved into the one
  // composer, and the second text field on the screen went with it.
  { id: 'ideas', scope: 'board', order: 2, showsBoard: false, showsObjects: false, brainIsSurface: false, persist: true, composerIntents: ['captureIdea', 'ask'] },
  // WHAT THE PROJECT'S FOLDERS KNOW (PRD 38) — the knowledge graph of a reviewed folder:
  // code or documents, in 3D, through lenses, with findings that seed the ONE composer.
  //
  // Board-scoped like `insights`: knowledge is stored per PROJECT, so there is no card to
  // enter it from. Offered from Idea on, because reading what you already have (the specs,
  // the contracts, the research folder) is where an idea starts — and kept in every later
  // phase, where the code pack's Structure, Partitions and Live judge what was built. It
  // persists: a reviewed folder is a place somebody chose to keep reading.
  { id: 'knowledge', scope: 'board', order: 2.5, showsBoard: false, showsObjects: false, brainIsSurface: false, persist: true, worldReading: 'knowledge', composerIntents: ['ask'] },
  // THE ROOM — the people AND the work, in one space.
  //
  // It took the slot "3D space" used to hold, because it absorbed it. The 3D space
  // was a projection of the board through depth; the room seated the roster with a
  // capped wall of the same objects behind them. Two 3D readings of one board, two
  // cameras, and a person in one could not see the other. Now the session is a THING
  // in the room — a diorama of that same projection, placed on the table, the floor
  // or the wall — that opens at full size when pressed and minimises back to where it
  // was left (`CanvasRoomSurface`, `lib/canvas/roomSession.ts`).
  //
  // Board-scoped for the same reason `app` and `insights` are: a room is about the
  // whole session, so there is no card to enter it from and pressing it with nothing
  // selected has an answer.
  //
  // `showsObjects` is FALSE, and the distinction matters. The diorama in the room is
  // a reading: it can be placed, but its cards cannot be moved, aligned or framed, so
  // floating "6 selected · Align · Frame" over a standup would be a toolbar for
  // something nobody in the room can act on. Once the session is OPEN at full size
  // the objects ARE on screen and movable — and the projection says so itself by
  // publishing its `Canvas3DControls`, which is the live answer the host reads for
  // the selection toolbar rather than a second flag here that would be wrong half
  // the time.
  //
  // It does NOT persist as a remembered choice, and it does not need to: the room is
  // where every fresh or reloaded canvas lands anyway (`CANVAS_LANDING_SURFACE` — the
  // World with no object open), so there is nothing to restore.
  { id: 'room', scope: 'board', order: 3, showsBoard: false, showsObjects: false, brainIsSurface: false, persist: false, phasePathInScene: true, worldReading: 'room', composerIntents: ['ask'] },
  // The first surface that reads MANY objects as ONE artifact.
  //
  // Everything below this line is `scope: 'object'` — a medium whose own axis will not
  // fit in a card, entered from the card that IS it. An application is not shaped like
  // that: `backend/server.js`, `frontend/index.html` and the page they produce are three
  // cards and one thing, so there is no card to enter it from and the surface has to be
  // about the SESSION. That is also why it belongs in the rail, where pressing it with
  // nothing selected has an answer.
  //
  // It persists because it is a place somebody chose to work in — a builder iterating on
  // a running app is not taking a temporary reading of the board, the way 3D is.
  { id: 'app', scope: 'board', order: 4, showsBoard: false, showsObjects: false, brainIsSurface: false, persist: true, composerIntents: ['ask'], composerNextSteps: ['polish', 'mobile', 'section', 'copy', 'fix'] },
  // What the session is worth, read back. Board-scoped for the same reason `app` is:
  // graded-proof rate, active builders and the rest are about the WHOLE session, not
  // one card, so there is no card to enter it from. Unlike `app` it draws no objects
  // of its own — it reads the pinned/registry widgets the rest of the product already
  // shares (`WidgetCard`, `ReorderableWidgetGrid`) rather than inventing a second
  // metrics surface — so `showsObjects` stays false the way `chat`'s does.
  // WHAT IS RUNNING — the deployments, releases and app status the board already holds,
  // read as one place. Offered from Run (`canvasPhases.ts`), because before something is
  // deployed there is nothing to operate. It composes existing panels (the releases
  // lifecycle, the App surface's own status) rather than a second editor for either.
  { id: 'operate', scope: 'board', order: 5, showsBoard: false, showsObjects: false, brainIsSurface: false, persist: true, composerIntents: ['ask'] },
  { id: 'insights', scope: 'board', order: 6, showsBoard: false, showsObjects: false, brainIsSurface: false, persist: true, composerIntents: ['ask'] },
  // Recordings of this canvas — the "watch how people used this" reading. Board-scoped
  // like Insights: a visit is about the whole session, so there is no card to enter
  // it from. Offered from Measure (`canvasPhases.ts`) because before anyone has used
  // the canvas there is nothing to play back.
  { id: 'sessions', scope: 'board', order: 6.5, showsBoard: false, showsObjects: false, brainIsSurface: false, persist: true, composerIntents: ['ask'] },
  // The three medium runtimes. Each is a PROMOTION: the editor already existed, squeezed
  // into a node body where the medium's own axis had nowhere to go — a paged document in a
  // card, a playable build behind a bespoke `gameFocus` boolean, and a multi-track edit
  // with no room for a second track. None of them persists, because a surface bound to one
  // object cannot be restored without it.
  // REACH, laid out as a place: the Make-it-real door's rows — prove it, publish, sell,
  // tell people — as sections, each opening the panel that door already opens. The door
  // stays; this is where a session in Reach WORKS rather than a menu it passes through.
  { id: 'launch', scope: 'board', order: 7, showsBoard: false, showsObjects: false, brainIsSurface: false, persist: true, composerIntents: ['ask'] },
  { id: 'page', scope: 'object', order: 8, showsBoard: false, showsObjects: false, brainIsSurface: false, persist: false, composerIntents: ['ask'] },
  { id: 'play', scope: 'object', order: 9, showsBoard: false, showsObjects: false, brainIsSurface: false, persist: false, composerIntents: ['ask'] },
  // A site is pages AND a width. It is not the `page` surface with more room: that one
  // draws ONE sheet at a reading measure, and a website is a set of pages you move
  // between at a width you choose. Two axes the sheet does not have, so two surfaces.
  { id: 'site', scope: 'object', order: 10, showsBoard: false, showsObjects: false, brainIsSurface: false, persist: false, composerIntents: ['ask'] },
  { id: 'timeline', scope: 'object', order: 11, showsBoard: false, showsObjects: false, brainIsSurface: false, persist: false, composerIntents: ['ask'] },
  // A `world` object is a place with its own camera and props, not a page — it does
  // not fit the sheet/build/track shapes above any more than they fit each other. It
  // does not persist as the active surface for the same reason they don't: a surface
  // bound to one object snaps back to the board on reload, not into an editor whose
  // target it has to re-find.
  { id: 'world', scope: 'object', order: 12, showsBoard: false, showsObjects: false, brainIsSurface: false, persist: false, composerIntents: ['ask'] },
  // THE AI SCENE — a `scene` object's generation panel (prompt, model, Generate).
  //
  // This id used to be the rail's "3D space", which forked on whether a `scene`
  // object was bound: unbound, the board's depth projection; bound, this panel. The
  // projection now lives in the room (above), so what is left is what this always
  // was underneath — the surface of ONE object, entered from its card, meaningless
  // without it — and it is declared as exactly that. The id stays: the object registry
  // and the generation panel both name it, and nothing about an id says "rail".
  { id: 'scene3d', scope: 'object', order: 13, showsBoard: false, showsObjects: false, brainIsSurface: false, persist: false, composerIntents: ['ask'] },
  // THE ROOM. A live poll's own axis is the people answering it — a join address on the
  // wall, a count that moves, and two controls (open/close voting, show/hide the count)
  // that are pressed while a room watches. A ~340px card can preview a question; it
  // cannot be the thing a workshop is run from, which is the same argument `play` and
  // `timeline` make about a build and an edit.
  //
  // It does not persist, for the reason every object-scoped surface does not: coming
  // back tomorrow should land on the board, not inside a poll that closed last night.
  { id: 'facilitate', scope: 'object', order: 14, showsBoard: false, showsObjects: false, brainIsSurface: false, persist: false, composerIntents: ['ask'] },
  // THE MONTH — and the one entry on this list that used to be somewhere else.
  //
  // ── WHY IT STOPPED BEING A BOARD SURFACE ─────────────────────────────────────
  // It shipped in the rail beside Chat, Board, 3D and App, on the argument that a month
  // is "about every dated card at once" and so has no card to be entered from. That
  // argument was about ONE reading of a month — this board's own dates — and it silently
  // made that reading the only one there could ever be. A release calendar, a send
  // calendar, the team's leave and an on-call rotation are four calendars a person
  // legitimately wants at once, and a rail entry is a MODE: you cannot have two, cannot
  // put one beside another, and cannot point one at meetings, releases, tasks, holidays
  // or a connected account whose dates already existed elsewhere in this product.
  //
  // So the reading became a value on a `calendar` OBJECT (its `source`), and this is the
  // surface that object opens at full size — the same promotion `page`, `play` and
  // `timeline` each got, and for the identical reason: a month with an hour grid and a
  // detail panel does not fit in a ~340px card, and the card previews it.
  //
  // It does not persist, like every object-scoped surface: it cannot be restored without
  // knowing WHICH calendar, and a reload should land on the board rather than inside a
  // month whose card the reader may since have deleted.
  { id: 'calendar', scope: 'object', order: 15, showsBoard: false, showsObjects: false, brainIsSurface: false, persist: false, composerIntents: ['ask'] },
  { id: 'form', scope: 'object', order: 16, showsBoard: false, showsObjects: false, brainIsSurface: false, persist: false, composerIntents: ['ask'] },
  // A hand-built 3D MODEL. The axis a card cannot draw is the turn: an orbit camera around a
  // part you can pick, move and size. It is not `scene3d` (the AI scene's generation panel,
  // bound to a `scene` object) and not `world` (a place you walk): its object is a solid
  // that exports as STL/STEP. Object-scoped and non-persistent, like every runtime here.
  { id: 'model3d', scope: 'object', order: 17, showsBoard: false, showsObjects: false, brainIsSurface: false, persist: false, composerIntents: ['ask'] },
];

/**
 * The surfaces the World offers as places of their own (`BoardAgentWorld`'s destinations).
 * Object-scoped ones are excluded because opening "page" with nothing selected has no answer —
 * they are entered from the object that IS the page. The World reads this rather than filtering
 * on `scope` itself, so "what is a place" is decided once, here, beside the entries.
 */
export function boardCanvasSurfaces(): readonly CanvasSurfaceDef[] {
  return CANVAS_SURFACES.filter((def) => def.scope === 'board').sort((a, b) => a.order - b.order);
}

export const DEFAULT_CANVAS_SURFACE: CanvasSurfaceId = 'graph';

const BY_ID = new Map<CanvasSurfaceId, CanvasSurfaceDef>(CANVAS_SURFACES.map((def) => [def.id, def]));

/**
 * Which World reading a surface is drawn in, or null when it is drawn on its own.
 *
 * THERE IS ONLY THE WORLD. Every board surface (Board, Chat, Ideas, App, Operate, Insights, Visitors, Launch) is an object in it:
 * it opens in the World's ONE object panel over the still-visible world, never as a page that replaces it — the Board too, its
 * kept-mounted React Flow tree laid over the panel's page frame. `knowledge` is the World's own knowledge reading, and a surface
 * opened from it stays in that reading. An object-scoped surface reads in the World its origin reads in (opened from the World,
 * or from a board surface in its panel); with no origin (a lens's entry object) it is drawn on its own.
 */
export function canvasWorldReading(surface: CanvasSurfaceId, origin?: CanvasSurfaceId | null): 'room' | 'knowledge' | null {
  const def = canvasSurfaceDefinition(surface);
  if (def.worldReading) return def.worldReading;
  if (def.scope === 'object') return origin && canvasSurfaceDefinition(origin).scope === 'board' ? canvasWorldReading(origin) : null;
  return origin === 'knowledge' ? 'knowledge' : 'room';
}

/**
 * How a surface opens from its object in the World — ONE answer per registry entry, read by the stage and pinned table-driven:
 * `reading` turns the World itself to that 3D reading (interactive in 3D: the Room, Knowledge); `panel` draws the surface in the
 * World's ONE object panel over the still-visible world (every other surface: the Board's and the App's kept-alive trees laid
 * over its page frame, the rest as its body).
 */
export type CanvasWorldOpening = 'reading' | 'panel';

export function canvasWorldOpening(surface: CanvasSurfaceId): CanvasWorldOpening {
  return canvasSurfaceDefinition(surface).worldReading ? 'reading' : 'panel';
}

/** The surface's rules. Falls back to the default rather than throwing, so a stale
 *  stored id or a stray query param degrades to the board instead of a blank page. */
export function canvasSurfaceDefinition(id: CanvasSurfaceId): CanvasSurfaceDef {
  return BY_ID.get(id) ?? BY_ID.get(DEFAULT_CANVAS_SURFACE)!;
}

export function isCanvasSurfaceId(value: unknown): value is CanvasSurfaceId {
  return typeof value === 'string' && BY_ID.has(value as CanvasSurfaceId);
}

export function sanitizeCanvasSurface(value: unknown): CanvasSurfaceId {
  return isCanvasSurfaceId(value) ? value : DEFAULT_CANVAS_SURFACE;
}

export const CANVAS_SURFACE_STORAGE_KEY = 'builderforce:create:surface';

/**
 * WHERE A FRESH OR RELOADED CANVAS LANDS: THE WORLD, in its room reading, with NO object open.
 *
 * The Canvas IS the World, and an object's panel opens only when the person clicks that object (or a command / deep link names
 * it). The Board is an object like any other (`canvasWorldOpening('graph') === 'panel'`), so landing on `DEFAULT_CANVAS_SURFACE`
 * would open the Board's panel unasked. `DEFAULT_CANVAS_SURFACE` stays the board: it is the stage's kept-mounted React Flow tree
 * and the fallback for an unknown id, not where a canvas opens.
 */
export const CANVAS_LANDING_SURFACE: CanvasSurfaceId = 'room';

/**
 * Whether a surface is remembered across a reload: a PLACE the person chose (`persist`) that is drawn as the World itself (a
 * World reading, `canvasWorldOpening` 'reading'). A surface that opens in the object panel is never restored — a reload must not
 * open a panel nobody clicked — and a projection is never remembered. ONE rule, read by both the write and the read.
 */
function restoredOnReload(id: CanvasSurfaceId): boolean {
  return canvasSurfaceDefinition(id).persist && canvasWorldOpening(id) === 'reading';
}

/** The surface a returning visitor lands on: the remembered World reading, else the World (`CANVAS_LANDING_SURFACE`). */
export function readCanvasSurface(): CanvasSurfaceId {
  if (typeof window === 'undefined') return CANVAS_LANDING_SURFACE;
  try {
    const stored = sanitizeCanvasSurface(window.localStorage.getItem(CANVAS_SURFACE_STORAGE_KEY));
    return restoredOnReload(stored) ? stored : CANVAS_LANDING_SURFACE;
  } catch (error) {
    console.warn('[canvasSurfaces] the remembered surface could not be read; landing on the World:', error);
    return CANVAS_LANDING_SURFACE;
  }
}

export function writeCanvasSurface(id: CanvasSurfaceId): void {
  if (typeof window === 'undefined') return;
  try {
    // Only what a reload restores is written, so leaving a panel or a projection cannot resurrect it — the last World reading
    // the person chose is what is remembered.
    if (!restoredOnReload(id)) return;
    window.localStorage.setItem(CANVAS_SURFACE_STORAGE_KEY, id);
  } catch (error) {
    console.warn('[canvasSurfaces] the chosen surface could not be remembered (storage unavailable):', error);
  }
}
