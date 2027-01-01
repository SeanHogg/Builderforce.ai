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
 *  - `workbench`  — an operational page. It opens OVER the board as a panel
 *                   instead of replacing it, so "show me the runway" no longer
 *                   costs you the thing you were building. PRD 21 §3.4 fixes the
 *                   panel's width to one of three; {@link panelWidth} decides
 *                   which, here, so a route cannot invent a fourth.
 *  - `standalone` — marketing, auth, framed embeds, public browse, the restricted
 *                   gig shell. Unchanged: they keep their own chrome, and an
 *                   external viewer must never see the operator shell.
 *
 * Pure, so the buckets are a unit-testable table rather than emergent behaviour.
 */

import { classifyShell, isCanvasInvitationRoute, isReferenceSurface, rendersAppShell } from './shellRouting';
import { CANVAS_ROUTE } from './canvas/canvasHost';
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
 * So a workbench route is a panel, always. What it opens OVER is somebody
 * else's job: `LastBoardBridge` restores the last board, or starts a fresh
 * local-first one when there is nothing to restore, so the panel always has a
 * stage under it and ✕ always has a board to close to.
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
 * Which of the three widths a destination opens at (PRD 21 §3.4).
 *
 *   sheet — your own account: settings, profile, security, pricing.
 *   full  — a dashboard that needs the room; the board is one Esc away.
 *   wide  — everything else: an index beside a detail.
 *
 * A pure table rather than a `width` prop at each call site, because a prop is
 * how the documented three-step scale became twenty distinct panel widths.
 */
const SHEET_PATTERNS: RegExp[] = [
  /^\/settings(?:\/|$)/,
  /^\/security(?:\/|$)/,
  /^\/pricing(?:\/|$)/,
  // The billing console — your own account, so the same sheet Settings gets.
  /^\/billing(?:\/|$)/,
  /^\/profile(?:\/|$)/,
];

const FULL_PATTERNS: RegExp[] = [
  // The home dashboard is a wall of panels — metrics, the creation launcher and
  // the library. At `wide` it was a single column of squeezed cards.
  /^\/dashboard(?:\/|$)/,
  /^\/insights(?:\/|$)/,
  /^\/dashboards(?:\/|$)/,
  /^\/finops(?:\/|$)/,
  /^\/admin(?:\/|$)/,
  /^\/seat(?:\/|$)/,
];

export function panelWidth(pathname: string): 'sheet' | 'wide' | 'full' {
  if (SHEET_PATTERNS.some((pattern) => pattern.test(pathname))) return 'sheet';
  // A reference surface was written as a full-bleed marketing page, so it opens
  // at full and the reader narrows it if they would rather see more board.
  if (isReferenceSurface(pathname)) return 'full';
  if (FULL_PATTERNS.some((pattern) => pattern.test(pathname))) return 'full';
  return 'wide';
}
