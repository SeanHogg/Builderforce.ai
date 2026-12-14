/** Presentation defaults for the workspace and media editor. */
import type { CanvasSurfaceId } from './canvasSurfaces';
import type { ProjectModality } from './modality';
import type { CanvasPhase } from './canvasPhases';
import type { CanvasPromptPlacement } from './canvasPromptPlacement';
import { workspaceViewDefinition, type WorkspaceViewId } from './workspaceViews';

export type CanvasLens = 'canvas' | 'studio' | 'media';

/** An edge of the board. Spelled here rather than imported from the canvas's dock module:
 *  `lib/` does not reach into `components/` (it matches `BrainDockSide` structurally). */
export type CanvasLensDockSide = 'left' | 'right';

/** An object a lens opens on entry, by kind, and the object-scoped surface it opens it in. */
export interface CanvasLensEntryObject { kind: 'video'; surface: CanvasSurfaceId }

export interface CanvasLensDef {
  id: CanvasLens;
  /**
   * Which chrome is drawn. `topChrome` and `commandBar` are the canvas's own; the
   * `shell*` flags are read by the APP shell (`AppShell`), not the canvas — the operator
   * rail (and the top bar's button that opens it), the phone's bottom nav and the team
   * footer. Both shipped lenses set every flag the same way — one shell — but the flags
   * stay data so a lens that must draw less can say so in its row.
   */
  chrome: { topChrome: boolean; commandBar: boolean; shellSidebar: boolean; shellMobileNav: boolean; shellTeamBar: boolean };
  /**
   * The view the lens opens on (`lib/workspaceViews.ts`) — the ONE way the two lenses differ.
   * Applied when the board arrives with no surface chosen, and whenever the route moves the
   * board from one lens to the other; a surface a person already chose (a stored one, a
   * `?surface=` deep link) is never overridden on arrival.
   */
  initialView: WorkspaceViewId;
  /**
   * The lens's surface is HOME, not a place it visits: Escape from it does not hand the
   * board back, a surface that leaves it (a revealed card, a room) is a detour, and the
   * lens's own bar offers the way back. Neither shipped lens needs it any more — both draw
   * the surface switcher and the view bar, so nobody is stranded — but a lens that draws
   * neither would.
   */
  holdsSurface: boolean;
  /** The app the lens expects. Entering a board with no app and no code cards creates one of this modality. */
  appModality: ProjectModality | null;
  /** Lowest phase the lens needs offered (so its surface has a tab). */
  phaseFloor: CanvasPhase | null;
  /** Brain dock forced on entry — a presentation, never written to the person's stored preference.
   *  Null for both shipped lenses: the dock's DEFAULT is the left edge (`brainDockPreferences`),
   *  and a person's own saved side wins in either. */
  brainDock: { side: CanvasLensDockSide; open: true } | null;
  /** Composer placement forced while the lens is active (wins over the stored preference while the dock is drawn). */
  promptPlacement: CanvasPromptPlacement | null;
  /** The canvas's own tours (the chrome walkthrough, the board walkthrough). A lens that does
   *  not draw the chrome they point at must not offer them — nor spend the first-visit offer. */
  tours: boolean;
  /** The object the lens opens on arrival (creating one when the board has none and the
   *  viewer may edit), or null. Object-scoped surfaces need an object, so a lens cannot
   *  name `timeline` as its `surface`; it names the object instead. */
  entryObject: CanvasLensEntryObject | null;
}

export const CANVAS_LENSES: readonly CanvasLensDef[] = [
  { id: 'canvas', chrome: { topChrome: true, commandBar: true, shellSidebar: true, shellMobileNav: true, shellTeamBar: true }, initialView: 'room', holdsSurface: false, appModality: null, phaseFloor: null, brainDock: null, promptPlacement: null, tours: true, entryObject: null },
  // Keep the legacy lens ID readable for existing host values. Web bookmarks use the canvas row.
  { id: 'studio', chrome: { topChrome: true, commandBar: true, shellSidebar: true, shellMobileNav: true, shellTeamBar: true }, initialView: 'preview', holdsSurface: false, appModality: 'designer', phaseFloor: 'make', brainDock: null, promptPlacement: null, tours: true, entryObject: null },
  // Media: the canvas chrome, opened on the board's video in the timeline editor.
  { id: 'media', chrome: { topChrome: true, commandBar: true, shellSidebar: true, shellMobileNav: true, shellTeamBar: true }, initialView: 'board', holdsSurface: false, appModality: null, phaseFloor: 'make', brainDock: null, promptPlacement: null, tours: true, entryObject: { kind: 'video', surface: 'timeline' } },
];

export const DEFAULT_CANVAS_LENS: CanvasLens = 'canvas';

const BY_ID = new Map<CanvasLens, CanvasLensDef>(CANVAS_LENSES.map((def) => [def.id, def]));

export function isCanvasLens(value: unknown): value is CanvasLens {
  return typeof value === 'string' && BY_ID.has(value as CanvasLens);
}

/** The lens's rules. Falls back to the canvas lens rather than throwing, like `canvasSurfaceDefinition`. */
export function canvasLensDefinition(id: CanvasLens): CanvasLensDef {
  return BY_ID.get(id) ?? BY_ID.get(DEFAULT_CANVAS_LENS)!;
}

/** Legacy session bookmarks and the precached device entry share workspace chrome. */
const STUDIO_LENS_ROUTE = /^\/studio\/(?!project(?:\/|$))[^/]+\/?$/;
/** A board opened on the canvas: `/create/<sessionId>` (and the creation entries under it). */
const CANVAS_LENS_ROUTE = /^\/create\/[^/]+/;
/** A board opened on the media (video) lens: `/media/<sessionId>`. */
const MEDIA_LENS_ROUTE = /^\/media\/[^/]+\/?$/;

/**
 * Which lens THIS route presents its board through, or null when the route puts no
 * creation board on the stage. ONE function, read by the shell's stage policy
 * (`workbenchPolicy.isStageRoute`) and by `AppShell` for the sidebar — so "is this a
 * board" and "how is it presented" can never be answered from two lists.
 */
export function lensForRoute(pathname: string): CanvasLens | null {
  if (STUDIO_LENS_ROUTE.test(pathname)) return 'canvas';
  if (MEDIA_LENS_ROUTE.test(pathname)) return 'media';
  if (CANVAS_LENS_ROUTE.test(pathname)) return 'canvas';
  return null;
}

/** The surface a lens keeps the reader on, or null when it keeps none (`holdsSurface`). */
export function canvasLensHome(def: CanvasLensDef): CanvasSurfaceId | null {
  return def.holdsSurface ? workspaceViewDefinition(def.initialView).surface : null;
}

/** The default destination for exits without a recorded origin. */
export function canvasLensExit(def: CanvasLensDef, surface: CanvasSurfaceId): CanvasSurfaceId | null {
  const home = canvasLensHome(def);
  if (home === surface) return null;
  const destination = home ?? workspaceViewDefinition(def.initialView).surface;
  return destination === surface ? null : destination;
}

/** Where each lens addresses a session — one row per lens, beside the registry. */
const LENS_SESSION_PATHS: Readonly<Record<CanvasLens, string>> = {
  canvas: '/create',
  studio: '/create',
  media: '/media',
};

export function canvasLensSessionPath(lens: CanvasLens, sessionId: string, query?: URLSearchParams | Readonly<Record<string, string | null | undefined>>): string {
  const path = LENS_SESSION_PATHS[lens] + '/' + encodeURIComponent(sessionId);
  const search = query instanceof URLSearchParams ? query : new URLSearchParams();
  if (!(query instanceof URLSearchParams)) {
    for (const [key, value] of Object.entries(query ?? {})) if (value) search.set(key, value);
  }
  const tail = search.toString();
  return tail ? `${path}?${tail}` : path;
}

/**
 * The chrome the lens THIS route presents its board through asks for, or null when the
 * route puts no board on the stage. What the app shell reads to decide its own pieces —
 * the rail, the phone's bottom nav, the team footer — so it never compares lens ids.
 */
export function lensChromeForRoute(pathname: string): CanvasLensDef['chrome'] | null {
  const lens = lensForRoute(pathname);
  return lens ? canvasLensDefinition(lens).chrome : null;
}
