/**
 * Which bucket a route falls into — the classifier that replaces "every route is
 * a page that replaces the screen".
 *
 * Three buckets, and a route declares its bucket by SHAPE rather than by being
 * listed in a central map that becomes a six-hundred-line file nobody reviews:
 *
 *  - `stage`      — the board itself. The route sets active-canvas state and
 *                   renders nothing, so switching between canvas modes no longer
 *                   remounts the board.
 *  - `workbench`  — an operational page. It opens in the World's left panel
 *                   instead of replacing the World, so "show me the runway" no longer
 *                   costs you the thing you were building. {@link opensFull} says
 *                   whether it starts over the World's whole width.
 *  - `standalone` — marketing, auth, framed embeds, public browse, the restricted
 *                   gig shell. Unchanged: they keep their own chrome, and an
 *                   external viewer must never see the operator shell.
 *
 * Pure, so the buckets are a unit-testable table rather than emergent behaviour.
 */

import { classifyShell, isCanvasInvitationRoute, isReferenceSurface, rendersAppShell } from './shellRouting';
import { CANVAS_INVITATION_ROUTE, CANVAS_JOIN_ROUTE, CANVAS_NEW_ROUTE, CANVAS_ROUTE, DEVICE_BOARD_ROUTE, canvasAppPath, canvasSegmentOf } from './canvas/canvasHost';
import { lensChromeForRoute, lensForRoute } from './canvasLens';

export type RouteBucket = 'stage' | 'workbench' | 'standalone';

/**
 * Canvas surfaces. Each is a MODE of one stage rather than its own component
 * tree — which is the reason this list can grow (PRD 18 brings more runtimes)
 * without the stage being rebuilt per runtime.
 *
 * The creation board's own routes — `/create/<id>` and the Media lens's
 * `/media/<id>` — are not listed here: {@link lensForRoute} owns them, so "is this a
 * board" and "which lens presents it" are one answer (`lib/canvasLens.ts`).
 */
const STAGE_PATTERNS: RegExp[] = [
  /^\/brainstorm(?:\/|$)/,
  /^\/workflows\/builder(?:\/|$)/,
];

/**
 * App-shell routes that still own the whole screen. A single Project keeps its
 * dedicated editor for now; build workspaces are opened from Canvas objects.
 *
 * `/sales/*` — but NOT `/sales`. The pattern here used to be `/^\/sales(?:\/|$)/`,
 * written when `/sales` WAS the launcher: it provisioned a workspace, seeded the
 * prescriptive canvas and redirected, so it owned the screen by definition. The
 * launcher moved to `/sales/canvas` and `/sales` became the associate's HUB — a
 * referral link to copy, a lead to check, a payout to chase — which is the
 * definition of a thing you consult without leaving what you were doing. The
 * pattern did not move with it, so the hub kept unmounting the board it is
 * supposed to open over, and both its own doc comment and the route's said
 * otherwise. Its two sub-routes stay here: `/sales/canvas` and
 * `/sales/referral-claim` are transient full-screen launchers that redirect, and
 * a redirect has nothing to put in a panel.
 */
const FULL_WIDTH_PATTERNS: RegExp[] = [
  /^\/projects\/[^/]+$/,
  /^\/freelancer(?:\/|$)/,
  /^\/sales\/.+/,
];

/** True when this route puts a board on the stage rather than rendering a page. */
export function isStageRoute(pathname: string): boolean {
  return lensForRoute(pathname) !== null || STAGE_PATTERNS.some((pattern) => pattern.test(pathname));
}

/**
 * The whole World, with every session's area on the ground. Still a `workbench` destination for what a guest may open over a board,
 * but it takes the content area itself: it is the ground the boards stand on, never a drawer over one of them.
 */
export function isWorldRoute(pathname: string): boolean {
  return pathname === CANVAS_ROUTE || pathname === `${CANVAS_ROUTE}/`;
}

/** What stands under the canvas beside its boards: the pages that make or find one, and the device shell, whose board is in its query. */
const DEVICE_BOARD_SEGMENT = canvasSegmentOf(DEVICE_BOARD_ROUTE);
const NO_BOARD_SEGMENTS: ReadonlySet<string | null> = new Set([
  canvasSegmentOf(CANVAS_NEW_ROUTE), canvasSegmentOf(CANVAS_INVITATION_ROUTE), canvasSegmentOf(CANVAS_JOIN_ROUTE), canvasSegmentOf(canvasAppPath('')), DEVICE_BOARD_SEGMENT,
]);

/** The board this address names, as it is written there; null where it names none. */
function boardInAddress(pathname: string): string | null {
  if (lensForRoute(pathname) === null) return null;
  const canvasSegment = canvasSegmentOf(pathname);
  if (canvasSegment !== null) return NO_BOARD_SEGMENTS.has(canvasSegment) ? null : canvasSegment;
  return pathname.split('/')[2] || null;
}

/** Whether this address is a board's own, through any lens. Unlike {@link isStageRoute}, not the pages that make or find one. */
export function isBoardRoute(pathname: string): boolean {
  return boardInAddress(pathname) !== null || canvasSegmentOf(pathname) === DEVICE_BOARD_SEGMENT;
}

/** Whether this address names ANOTHER board than `sessionId`: the one it names is on its way to the stage, and the last one has been left. */
export function namesAnotherBoard(pathname: string, sessionId: string): boolean {
  const named = boardInAddress(pathname);
  return named !== null && named !== sessionId && named !== encodeURIComponent(sessionId);
}

/**
 * The page draws the World's own header (the whole World, or a board seen through a lens that has one), for everybody: the shell
 * draws only its brand cell beside it, and no second bar.
 */
export function hasWorldHeader(pathname: string): boolean {
  if (isCanvasInvitationRoute(pathname)) return false;
  return isWorldRoute(pathname) || lensChromeForRoute(pathname)?.topChrome === true;
}

export function classifyRoute(pathname: string): RouteBucket {
  // A reference surface is a page to a visitor and a PANEL to a signed-in
  // person (§11.4.5). It reaches here only once `rendersAppShell` has decided
  // the operator shell applies, i.e. only when signed in — so by the time we
  // are classifying it, it is a workbench.
  if (isReferenceSurface(pathname)) return 'workbench';
  // Anything else outside the operator shell keeps its own chrome, by definition.
  if (classifyShell(pathname) !== 'app') return 'standalone';
  if (isStageRoute(pathname)) return 'stage';
  if (FULL_WIDTH_PATTERNS.some((pattern) => pattern.test(pathname))) return 'standalone';
  return 'workbench';
}

/**
 * Should the panel be open right now?
 *
 * The ROUTE decides, and nothing else. It used to take a second argument — "is
 * there a board to keep?" — on the reasoning that a panel exists to preserve a
 * canvas, so with no canvas there is nothing to preserve and the page may as
 * well take the screen. That reasoning is sound about the MECHANISM and wrong
 * about the PRODUCT: it made one destination render as two different things.
 * `/incidents` opened as a drawer over your board and as a full-bleed page ten
 * minutes earlier, with a different width, a different index, a different way
 * out and a different place for its title — and the difference was invisible
 * state the person could not see or predict. "The UI/UX is inconsistent
 * throughout" is that, exactly.
 *
 * So a workbench route is a panel, always. Which World it opens over is
 * `lib/canvas/worldAddress`'s to say, and closing it is going there.
 */
export function panelOpen(pathname: string): boolean {
  return classifyRoute(pathname) === 'workbench';
}

/**
 * Does THIS visitor get the operator shell on THIS route, given that the shell
 * is already holding a board?
 *
 * `rendersAppShell` answers it from the route and the session alone, and for a
 * signed-in person that is the whole answer. For a GUEST it was not, and the
 * gap was the corollary the whole PRD rests on — *a route may never unmount the
 * stage* — being true for everyone except the person the anonymous board exists
 * for. Someone building on a local board who clicked Insights, Finance, Growth,
 * Governance, Reliability, People, Revenue, Investors or Hiring left the app
 * shell entirely: `MarketingShell` mounted, `CanvasStage` unmounted, and the
 * board — which lives in memory, because it has no account to be saved to —
 * was gone. The page they got in exchange was the "This is part of
 * Builderforce.ai" teaser, i.e. they paid for a locked door with their work.
 *
 * So a guest holding a board keeps the operator shell on any route that would
 * open as a PANEL. The teaser still renders — it is the honest answer to "can I
 * see Finance?" — but it renders in the panel, over a board that is still
 * there, and `Esc` puts them back (PRD 21 §11.4.4: a dim row is an invitation).
 * Scoped to `workbench` deliberately: a full-width route has nowhere to put the
 * panel, and the public marketing pages must keep marketing chrome.
 */
export function rendersOperatorShell(pathname: string, isAuthenticated: boolean, hasBoard: boolean): boolean {
  if (rendersAppShell(pathname, isAuthenticated)) return true;
  return hasBoard && classifyRoute(pathname) === 'workbench';
}

/**
 * Whether a page opens over the whole width of the World. Every place opens beside it, as in the design, and the person makes it
 * wider; only a reference surface, written as a full-bleed page, starts wide. What they chose last is kept (`usePanelWidth`).
 */
export function opensFull(pathname: string): boolean {
  return isReferenceSurface(pathname);
}
