import { useTranslations } from 'next-intl';
import { useState } from 'react';
import { BoardHeaderAttention, BoardHeaderSlot } from './shell/BoardHeaderSlot';
import MascotIcon from './MascotIcon';
import { usePathname } from 'next/navigation';
import dynamic from 'next/dynamic';
import { optionalSurface, requiredSurface } from './recoverableSurface';
import { LazyGuestAccountPrompt } from './guest/LazyGuestAccountPrompt';
import Sidebar from './Sidebar';
import TopBar from './TopBar';
import MarketingHeader from './MarketingHeader';
import MobileBottomNav from './MobileBottomNav';
import EmulationBar from './EmulationBar';
import BetaBanner from './beta/BetaBanner';
import PermissionDebuggerPanel from './PermissionDebuggerPanel';
import QaTelemetry from './QaTelemetry';
import { useAuth } from '@/lib/AuthContext';
import { useEmulation } from '@/lib/EmulationContext';
import { useSidebarCollapse } from '@/lib/useSidebarCollapse';
import { NavCountsProvider } from '@/lib/navCounts';
import { ShellIndex } from './shell/ShellIndex';
import { PlaceInWorld } from './shell/PlaceInWorld';
import { useOptionalActiveCanvas } from '@/lib/canvas/ActiveCanvasContext';
import { PlaceOverWorldProvider } from '@/lib/canvas/placeOverWorld';
import { useRememberWorld, useShownRoute, useWorldAddress } from '@/lib/canvas/worldAddress';
// A reference page whose title is DATA (a diagnostic, named by the API catalog)
// tells the panel what to call it; the provider is the wire between them and has
// to sit above BOTH the panel's view and the page it frames.
import { ReferenceChromeProvider } from '@/lib/referenceChrome';
import { isCanvasInvitationRoute } from '@/lib/shellRouting';
import { WorldStageProvider } from './creation-canvas/stage/worldStage';
import { WorldStageHost } from './creation-canvas/stage/WorldStageHost';
import { hasWorldHeader, isBoardRoute, isStageRoute, isWorldRoute } from '@/lib/workbenchPolicy';
import { lensChromeForRoute, lensForRoute } from '@/lib/canvasLens';

function CanvasLoading() {
  const t = useTranslations('creationCanvas');
  // Over the whole World the board waits hidden: it neither says it is loading nor takes half the World's width.
  if (isWorldRoute(useShownRoute())) return null;
  // `relative`: its word stands over a World that is held.
  return <div role="status" style={{ position: 'relative', flex: 1, display: 'grid', placeItems: 'center' }}>{t('loading')}</div>;
}

/** The board itself: a chunk that cannot be loaded says so on the stage and leaves the shell around it alone. */
const CanvasStage = requiredSurface(() => dynamic(
  () => import('./canvas/CanvasStage').then((module) => module.CanvasStage),
  { ssr: false, loading: CanvasLoading },
));

/** The whole World as its own page draws it, for a page that is open over it. */
const WholeWorldPage = requiredSurface(() => dynamic(() => import('@/app/create/CanvasWorldClient'), { ssr: false }));

/**
 * Off the first paint too: the roster renders nothing until a board is on the stage and its
 * roster read has answered, so its chips (and their avatar sizing, `lib/avatarSources`) must
 * not cost every route its parse (`check-root-closure.mjs`).
 */
const TeamBar = optionalSurface(() => dynamic(() => import('./team/TeamBar').then((module) => module.TeamBar)));

function isProjectIdPage(pathname: string | null): boolean {
  return pathname != null && /^\/projects\/[^/]+$/.test(pathname);
}

/** A canvas ITSELF is full-screen — through any lens, `/create/<id>` or the Media
 *  lens's `/media/<id>` (`lib/canvasLens.ts`). `/create` alone is the canvas library —
 *  an ordinary scrolling page — so it must not be swept into the edge-to-edge case. */
function isCreationPage(pathname: string | null): boolean {
  return pathname != null && lensForRoute(pathname) !== null;
}

/** Deep full-screen routes render edge-to-edge with no index. */
function isFullScreenRoute(pathname: string | null): boolean {
  if (pathname == null) return false;
  if (isProjectIdPage(pathname)) return true;
  if (isCreationPage(pathname)) return true;
  return false;
}

/**
 * The shell (PRD 21 §3.1).
 *
 * Left panel: the person's SESSIONS. Centre: the board, mounted once and kept.
 * Footer: the TEAM — the always-on seats beside the humans you invited. Every
 * other destination opens in the World's left panel (`PlaceInWorld`) rather than as a page that
 * replaces the World, which is the one corollary the rest of the PRD is downstream of:
 * a route may change what is on screen, it may never unmount the stage.
 */
export default function AppShell({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const { emulation } = useEmulation();
  const { isAuthenticated, tenant } = useAuth();

  // Project pages force icon-only mode. Everywhere the collapsed rail keeps the canvas
  // spacious, which §3.2 calls the default posture for real work; the open menu lies over it.
  const routeCollapsed = isProjectIdPage(pathname);
  const { collapsed: navCollapsed, toggle: toggleNav, collapse: collapseNav } = useSidebarCollapse(routeCollapsed);

  // The board, if one is open. It is mounted HERE rather than by the route, so
  // opening a page no longer throws it away — see CanvasStage.
  const canvas = useOptionalActiveCanvas();
  const stageActive = canvas?.active != null && canvas.stageHosted;
  // A page of the workbench is a place in the World: it opens in the World's own left panel, over the session the person was in or
  // over the whole World, and the shell round it is that World's. So the chrome asks for the screen on show, and only the page
  // itself for the address.
  useRememberWorld();
  const world = useWorldAddress();
  const shown = world ?? pathname ?? '';
  const placed = world !== null && world !== pathname;
  const onStage = isStageRoute(shown);
  // The lens this route presents its board through decides whether the operator rail is
  // drawn at all — read off the registry, never a path comparison here.
  // Read once: the rail , the phone's bottom nav
  // and the team footer each follow their own flag.
  const lensChrome = lensChromeForRoute(shown);
  // The page brings the World's header: the route says so, so the first frame is already laid out for it.
  const mergeHeader = hasWorldHeader(shown);
  const [headerSlot, setHeaderSlot] = useState<HTMLDivElement | null>(null);
  const [headerAttention, setHeaderAttention] = useState(false);
  const lensHidesSidebar = lensChrome != null && !lensChrome.shellSidebar;
  // The whole World takes the content area, edge to edge.
  const wholeWorld = isWorldRoute(shown);
  // From the first frame, so a board restored behind the page never moves the page to another branch; and on a board's own address
  // before it is up, so the ONE World stays where it is between the whole World and a session.
  const split = stageActive || placed || ((wholeWorld || isBoardRoute(shown)) && (canvas?.stageHosted ?? false));
  // The page, with the ONE catch-all invitation over it: a signed-out visitor
  // whose read on this route was refused sees why an account matters, centred in
  // a dismissible modal rather than wedged into whatever corner a full-screen
  // surface left free. It portals to <body>, so its position here buys only the
  // mount; it decides its own visibility (see its note) and stands down whenever
  // a section has already said it inline. Built once so the three branches below
  // cannot disagree about whether it is there.
  const page = (
    <>
      <LazyGuestAccountPrompt placement="shell" />
      {children}
    </>
  );

  return (
    <ReferenceChromeProvider>
    <div
      className="app-frame"
      // The bottom nav's clearance is reserved at the frame (`--mobile-nav-height`), so a
      // lens that does not draw the bar zeroes the token here rather than leaving a gap.
      {...(lensChrome && !lensChrome.shellMobileNav ? { 'data-shell-mobile-nav': 'off' } : {})}
    >
      <EmulationBar />
      {/* The open beta on offer, if this person has not answered it yet. In flow
          at the top of the frame so it pushes the shell down rather than covering
          the nav; it decides its own visibility and costs nothing otherwise. */}
      <BetaBanner />
      <PermissionDebuggerPanel />
      <QaTelemetry />
      <div
        className={`shell ${navCollapsed ? 'nav-collapsed' : ''}${emulation ? ' emulation-active' : ''}`}
        // ON A PHONE A STAGE OR THE WORLD IS AN APP SCREEN: the page's own header is the only one, and the
        // shell draws none, not even the brand cell. Applied in `globals.css` under the SAME
        // `max-width: 767px` the bottom nav uses, which is the navigation there.
        {...(mergeHeader || (onStage && !isCanvasInvitationRoute(shown)) ? { 'data-phone-chrome': 'stage' } : {})}
        // A LENS THAT DRAWS NO RAIL. `globals.css` collapses the nav column and hides the
        // sidebar under this attribute, keeping the header row; the sidebar stays MOUNTED
        // so switching back to the canvas lens does not rebuild it.
        {...(lensHidesSidebar ? { 'data-shell-chrome': 'lens' } : {})}
        data-board-header={mergeHeader ? 'merged' : undefined}
        style={{ position: 'relative' }}
      >
        {/* ONE header per page. Where the page brings the World's (the whole World, a board), it is that one for
            everybody, and the shell adds only the brand cell over the rail. Sign in, "Keep your work" and the
            cart are then in the rail's account menu (`GuestAccountMenu`).
            On every other page the header follows the visitor: a guest keeps the site's, whose Product, Learn
            and Pricing they came by (with its own mobile drawer), and a signed-in
            person gets `TopBar`. Both render in the same grid area (`.shell > .mh`). */}
        {mergeHeader || isAuthenticated
          ? <TopBar boardSlot={mergeHeader ? headerSlot : undefined} onBoardNews={mergeHeader ? setHeaderAttention : undefined} />
          : <MarketingHeader />}
        <Sidebar
          collapsed={navCollapsed}
          onToggleCollapsed={toggleNav}
          onCollapse={collapseNav}
        />
        <NavCountsProvider>
          <main
            id="main-content"
            className={`content${split ? ' app-full-height' : ''}`}
            style={{ width: '100%', paddingLeft: 0 }}
          >
            {/* Until the World has loaded, its header's ground, line and logo stand where it will be, and it then covers them. */}
            {mergeHeader && <div className="world-header-ground" data-testid="world-header-ground" aria-hidden="true"><MascotIcon size={22} className="bf-mark-glow" /></div>}
            {/* The header that takes the shell's controls is the board's or the whole World's page. */}
            <BoardHeaderSlot.Provider value={mergeHeader ? setHeaderSlot : null}>
            <BoardHeaderAttention.Provider value={headerAttention}>
            <WorldStageProvider hosted={canvas?.stageHosted ?? false}>
            <PlaceOverWorldProvider over={placed}>
            {split ? (
              // The board keeps its place in the tree in EVERY state, which is the
              // entire mechanism: React only preserves a component that stays mounted
              // at the same position, so the stage must never be moved between
              // branches to make room for a page. `placed` joins the condition so the
              // split is the layout from the FIRST frame: entering it a commit later,
              // once the bridge has a board, would remount the page.
              <div className="stage-split">
                {/* The ONE World of the whole World's page and of every board: first and always here, so it goes on between them. */}
                <WorldStageHost shown={onStage || world !== null} whose={tenant ? String(tenant.id) : null} />
                <CanvasStage />
                {placed ? <>
                  {/* Over the whole World, whose own page is not on screen: the same one. */}
                  {wholeWorld && <div className="stage-split__full" data-edge="bleed"><WholeWorldPage /></div>}
                  <PlaceInWorld world={world}>{page}</PlaceInWorld>
                </> : (
                  // Either a stage route — whose page component renders nothing,
                  // it only registers the board — or a route that keeps the whole
                  // screen (the IDE, a project). Both want the page in flow beside
                  // the stage; neither is allowed to drop it.
                  <div className={onStage ? 'stage-split__registrar' : 'stage-split__full'} data-edge={wholeWorld ? 'bleed' : undefined}>
                    {!onStage && !wholeWorld && !isFullScreenRoute(pathname) && <ShellIndex />}
                    {page}
                  </div>
                )}
              </div>
            ) : (
              <>
                {!wholeWorld && !isFullScreenRoute(pathname) && <ShellIndex />}
                {page}
              </>
            )}
            </PlaceOverWorldProvider>
            </WorldStageProvider>
            </BoardHeaderAttention.Provider>
            </BoardHeaderSlot.Provider>
          </main>
        </NavCountsProvider>
      </div>
      {/* The team, always on the footer — §3.3. It decides its own visibility. In the World the team is behind the
          header's People, a page open over it or not. */}
      {(lensChrome?.shellTeamBar ?? !wholeWorld) && !placed && <TeamBar />}
      {/* Usage meters and version + Terms/Privacy live in the sidebar
          (`Sidebar`'s own footer row) rather than floating over the board
          here — see its own doc. */}
      {(lensChrome?.shellMobileNav ?? true) && <MobileBottomNav />}
    </div>
    </ReferenceChromeProvider>
  );
}
