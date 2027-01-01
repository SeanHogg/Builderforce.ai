import { useTranslations } from 'next-intl';
import { useState } from 'react';
import { BoardHeaderSlot } from './shell/BoardHeaderSlot';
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
import { useMobileNav } from '@/lib/useMobileNav';
import { NavCountsProvider } from '@/lib/navCounts';
import { ShellIndex } from './shell/ShellIndex';
import { ShellPanel } from './shell/ShellPanel';
import { useOptionalActiveCanvas } from '@/lib/canvas/ActiveCanvasContext';
// A reference page whose title is DATA (a diagnostic, named by the API catalog)
// tells the panel what to call it; the provider is the wire between them and has
// to sit above BOTH the panel and the page it frames.
import { ReferenceChromeProvider } from '@/lib/referenceChrome';
import { isStageRoute, isWorldRoute, panelOpen } from '@/lib/workbenchPolicy';
import { lensChromeForRoute, lensForRoute } from '@/lib/canvasLens';

function CanvasLoading() {
  const t = useTranslations('creationCanvas');
  return <div role="status" style={{ flex: 1, display: 'grid', placeItems: 'center' }}>{t('loading')}</div>;
}

/** The board itself: a chunk that cannot be loaded says so on the stage and leaves the shell around it alone. */
const CanvasStage = requiredSurface(() => dynamic(
  () => import('./canvas/CanvasStage').then((module) => module.CanvasStage),
  { ssr: false, loading: CanvasLoading },
));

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
 * other destination arrives as a panel OVER the board rather than as a page that
 * replaces it, which is the one corollary the rest of the PRD is downstream of:
 * a route may change what is on screen, it may never unmount the stage.
 */
export default function AppShell({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const { emulation } = useEmulation();
  const { isAuthenticated } = useAuth();

  // Project pages force icon-only mode; otherwise use the stored choice.
  // The collapsed rail keeps the canvas spacious, which §3.2 calls the default
  // posture for real work; expanding it reveals the session list and search.
  const routeCollapsed = isProjectIdPage(pathname);
  const { collapsed: navCollapsed, toggle: toggleNav } = useSidebarCollapse(routeCollapsed);
  const { open: navOpen, openNav, closeNav } = useMobileNav();

  // The board, if one is open. It is mounted HERE rather than by the route, so
  // opening a page no longer throws it away — see CanvasStage.
  const canvas = useOptionalActiveCanvas();
  const stageActive = canvas?.active != null && canvas.stageHosted;
  const onStage = isStageRoute(pathname ?? '');
  // The lens this route presents its board through decides whether the operator rail is
  // drawn at all — read off the registry, never a path comparison here.
  // Read once: the rail (and the top bar's button that opens it), the phone's bottom nav
  // and the team footer each follow their own flag.
  const lensChrome = lensChromeForRoute(pathname ?? '');
  const [headerSlot, setHeaderSlot] = useState<HTMLDivElement | null>(null);
  const mergeHeader = isAuthenticated && lensChrome?.topChrome && lensChrome.shellSidebar;
  const lensHidesSidebar = lensChrome != null && !lensChrome.shellSidebar;
  // A workbench destination is a PANEL, whether or not a board happens to be on
  // the stage yet. Gating this on `stageActive` is what made the same route
  // render as two different products: a drawer when you had a canvas open and a
  // full-bleed page when you did not, with a different width, index and way out
  // each time. `LastBoardBridge` puts a board under it — restored or fresh — so
  // "the panel slides over a board that stays mounted" stays literally true; the
  // one frame before it lands is an empty stage, not a different layout.
  // Still `stageHosted`: the shells that have no stage at all (the embed tree,
  // marketing chrome) must not sprout one.
  // The whole World is the one destination that is not a panel: it takes the content area, edge to edge.
  const wholeWorld = isWorldRoute(pathname ?? '');
  const panelHosted = (canvas?.stageHosted ?? false) && !wholeWorld && panelOpen(pathname ?? '');
  // From the first frame, so a board restored behind the page never moves the page to another branch.
  const split = stageActive || panelHosted || (wholeWorld && (canvas?.stageHosted ?? false));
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
        // A STAGE ROUTE ON A PHONE IS AN APP SCREEN, and this attribute is how it says so.
        //
        // `/create/<id>` at phone width used to get the MARKETING HEADER over the board:
        // a brand lockup, a theme toggle, Sign in and a green "Keep your work" — 56px of
        // the top of a 640px screen belonging to the website rather than to the canvas,
        // above a persistent bottom nav, with the canvas's own chrome floating over
        // whatever was left. The canvas draws its own 52px header now
        // (`CanvasTopChrome`), every pixel of it about THIS session, so the shell's
        // header stands down rather than being drawn twice.
        //
        // Declared here and applied in `globals.css` under the SAME `max-width: 767px` the
        // bottom nav uses, so the header only goes on the widths the canvas has replaced
        // it at. Desktop is untouched. The sidebar drawer is not needed either: on a phone
        // stage route the bottom nav IS the navigation, and it stays.
        {...(onStage ? { 'data-phone-chrome': 'stage' } : {})}
        // A LENS THAT DRAWS NO RAIL. `globals.css` collapses the nav column and hides the
        // sidebar under this attribute, keeping the header row; the sidebar stays MOUNTED
        // so switching back to the canvas lens does not rebuild it.
        {...(lensHidesSidebar ? { 'data-shell-chrome': 'lens' } : {})}
        data-board-header={mergeHeader && headerSlot ? 'merged' : undefined}
        style={{ position: 'relative' }}
      >
        {/* One header per visitor, not one per shell.
            The operator shell is the SAME surface signed in or out (PRD 21 §0),
            and a guest reaches it from the marketing site — so arriving on a
            canvas used to replace the header they had just been navigating with
            a stub carrying a logo and a Marketplace link. Every way back into
            the product (Product, Learn, Features, Pricing) vanished at the exact
            moment somebody was deciding whether to sign up.
            So the header follows the VISITOR: `MarketingHeader` while signed
            out, `TopBar` once there is a session to switch scope, canvas and
            workspace in. Both render in the same grid area — see `.shell > .mh`.
            The marketing header owns its own mobile drawer, so the Sidebar's is
            handed over with it rather than left racing a second one open. */}
        {isAuthenticated ? <TopBar boardSlot={mergeHeader ? headerSlot : null} onMenuClick={lensHidesSidebar ? undefined : openNav} /> : <MarketingHeader />}
        <Sidebar
          collapsed={navCollapsed}
          onToggleCollapsed={toggleNav}
          mobileOpen={isAuthenticated && navOpen}
          onMobileClose={closeNav}
        />
        <NavCountsProvider>
          <main
            id="main-content"
            className={`content${split ? ' app-full-height' : ''}`}
            style={{ width: '100%', paddingLeft: 0 }}
          >
            {split ? (
              // Stage + panel. The board keeps its place in the tree in BOTH
              // states, which is the entire mechanism: React only preserves a
              // component that stays mounted at the same position, so the stage
              // must never be moved between branches to make room for a page.
              // `panelHosted` joins the condition so the split is the layout
              // from the FIRST frame: entering it a commit later, once the
              // bridge has a board, would remount the panel and every page
              // inside it.
              <div className="stage-split" data-panel={panelHosted ? 'open' : 'closed'}>
                <BoardHeaderSlot.Provider value={mergeHeader ? setHeaderSlot : null}>
                  <CanvasStage />
                </BoardHeaderSlot.Provider>
                {panelHosted ? (
                  <ShellPanel>
                    {page}
                  </ShellPanel>
                ) : (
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
          </main>
        </NavCountsProvider>
      </div>
      {/* The team, always on the footer — §3.3. It decides its own visibility. */}
      {(lensChrome?.shellTeamBar ?? true) && <TeamBar />}
      {/* Usage meters and version + Terms/Privacy live in the sidebar
          (`Sidebar`'s own footer row) rather than floating over the board
          here — see its own doc. */}
      {(lensChrome?.shellMobileNav ?? true) && <MobileBottomNav />}
    </div>
    </ReferenceChromeProvider>
  );
}
