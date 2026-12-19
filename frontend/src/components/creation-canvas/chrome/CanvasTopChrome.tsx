import { useBoardOnScreen } from '@/lib/canvas/BoardOnScreenContext';
import { BoardHeaderSlot } from '@/components/shell/BoardHeaderSlot';
import { useContext, type ReactNode } from 'react';
import type { CanvasSurfaceId } from '@/lib/canvasSurfaces';
import { CanvasPhoneAppBar } from '../CanvasPhoneAppBar';
import { CanvasSessionPill } from '../CanvasSessionPill';
import { PhaseStepper } from '../phase/PhaseStepper';
import { PhaseNextStep } from '../phase/PhaseNextStep';
import { StudioPersistence } from './StudioHeaderActions';
import { StudioHeader } from './StudioHeader';
import { StudioBreadcrumb } from './StudioBreadcrumb';
import { ProjectSwitcher } from './ProjectSwitcher';
import { StageToolbar } from './StageToolbar';
import { SurfaceTools } from './SurfaceTools';
import { useCanvasSurfaceDefinition } from '../canvasSurfaceContext';
import { useCanvasPhase } from '../phase/CanvasPhaseContext';
import { useWorldHeaderToolsMount } from './worldHeaderTools';
import { CanvasPhasePath } from '../phase/CanvasPhasePath';
import type { CanvasSessionActionHandler } from '../CanvasSessionActions';
import type { useCanvasBrainSurface } from '../hooks/useCanvasBrainSurface';
import styles from '../styles/chrome.module.css';
import headerStyles from '../styles/studioHeader.module.css';

export interface CanvasTopChromeProps {
  worldTools?: boolean;
  phoneViewport: boolean;
  /** Publishes `--canvas-top-chrome-space` — handed to whichever of the two chromes is drawn. */
  topChromeRef: (node: HTMLElement | null) => void;
  title: string;
  setSurface: (surface: CanvasSurfaceId) => void;
  collapsed: boolean;
  roster: ReturnType<typeof useCanvasBrainSurface>['rosterMembers'];
  /** The share action — the phone's roster chip opens it when it is offered. */
  share: CanvasSessionActionHandler;
  /** Handed to the phone app bar only on a phone — one host at a time for each sheet. */
  inviteMenu: ReactNode;
  boardMenu: ReactNode;
  onExitToLibrary?: () => void;
  notice: string;
  /** The app's health (`AppHealthPill`), when this view has no workspace panel of its own. */
  health?: ReactNode;
  /** The desktop header's right cluster (`StudioHeaderActions`). */
  actions?: ReactNode;
  workspaceSwitcher?: ReactNode;
  commands?: ReactNode;
  secondaryActions?: ReactNode;
  showProjectActions?: boolean;
  /** The session the project switcher marks as current; null where a host owns navigation. */
  sessionId?: string | null;
  /** The prompt's placement control, when this view lets the reader move the prompt. */
  promptControl?: ReactNode;
}

/** Desktop and phone each mount their own controls and measure the space they occupy. */
export function CanvasTopChrome({ worldTools, phoneViewport, topChromeRef, title, setSurface, collapsed, roster, share, inviteMenu, boardMenu, onExitToLibrary, notice, health, actions, workspaceSwitcher, commands, secondaryActions, showProjectActions, sessionId, promptControl }: CanvasTopChromeProps) {
  // Cached boards stay mounted. Only the visible board can receive shell controls.
  const headerSlot = useContext(BoardHeaderSlot);
  const mountHeader = useBoardOnScreen() ? headerSlot : null;
  const phaseValue = useCanvasPhase();
  // The Room says it in its scene (its sign station); everywhere else the chrome does.
  const pathInChrome = !useCanvasSurfaceDefinition().phasePathInScene;
  const worldToolsMount = useWorldHeaderToolsMount();
  if (!phaseValue) return null;
  // ONE header: while the World is on screen its tools (Views, Search, More) sit in this bar, at its end as in the mockup.
  const worldToolsSlot = worldTools && worldToolsMount ? <div ref={worldToolsMount} className={headerStyles.worldTools} data-testid="canvas-world-tools" /> : null;
  const { phase, setPhase } = phaseValue;
  // A surface drawn on its own (an entry object with no origin, `canvasWorldReading` null): its row hands the World back.
  const toWorld = () => setSurface('room');
  // The commands (people, undo / redo, views, full screen): their own row under the header, but while the World is on screen
  // they join the header's actions so the World gets ONE header row, as in the mockup (its own tools sit there too).
  const commandRow = <>{secondaryActions}{mountHeader && <div className={headerStyles.account} ref={mountHeader} />}{commands}</>;
  const shareRun = share.available !== false && !share.disabled ? share.run : undefined;
  // The World's project menu on a phone: the desktop header (and its picker) is not mounted there, so this is still the ONE picker.
  const phoneProjectMenu = phoneViewport && worldTools && sessionId ? <ProjectSwitcher
    compact
    title={title}
    currentId={sessionId}
    showProjectActions={showProjectActions}
    onExitToLibrary={onExitToLibrary}
    onShare={shareRun}
  /> : null;
  return <>
      {/* THE PHONE'S APP CHROME — a 52px canvas app bar (over the board's tools while the
          surface drawn on its own is on screen), drawn in place of the shell's header on a stage route
          (`AppShell`, `data-phone-chrome="stage"`). Stands down above 767px, where the
          floating cards below are the chrome instead. There is no surface strip: there is
          ONLY the World, and every surface is an object in it.

          The ref measures the bar AND the rows under it together — everything below has to
          clear them — and exactly one of this wrapper and the desktop card is ever handed it,
          because the other is `display:none` and a hidden box measures zero. */}
      <div
        ref={phoneViewport ? topChromeRef : undefined}
        className={styles.canvasPhoneChrome}
      >
        <CanvasPhoneAppBar
          title={title}
          phase={phase}
          onPhaseChange={setPhase}
          roster={roster}
          {...(shareRun ? { onOpenRoster: shareRun } : {})}
          // ONE host at a time for each sheet: handing them to both chromes and hiding
          // one would put two copies of each in the document.
          {...(phoneViewport ? { inviteMenu, boardMenu } : {})}
          {...(onExitToLibrary ? { onBack: onExitToLibrary } : {})}
          {...(phoneViewport && worldToolsSlot ? { tools: worldToolsSlot } : {})}
          {...(phoneProjectMenu ? { projectMenu: phoneProjectMenu } : {})}
        />
        {phoneViewport && workspaceSwitcher && (
          <div className={headerStyles.phoneWorkspaceSwitcher}>{workspaceSwitcher}</div>
        )}
        {phoneViewport && !worldTools && <SurfaceTools onWorld={toWorld} collapsed={collapsed} />}
        {phoneViewport && health}
        {phoneViewport && pathInChrome && <CanvasPhasePath />}
      </div>
      {/* THE DESKTOP'S chrome: one header over one stage toolbar, in one measured box so
          `--canvas-top-chrome-space` covers both. A phone has its own chrome above, and
          exactly one of the two is handed the ref and the status pieces. */}
      {!phoneViewport && <div ref={topChromeRef} className={headerStyles.region}>
        <StudioHeader persistence={sessionId ? <StudioPersistence /> : undefined}
          breadcrumb={<StudioBreadcrumb
            title={title}
            onExit={onExitToLibrary}
            workspaceSwitcher={workspaceSwitcher}
            switcher={sessionId ? <ProjectSwitcher
              title={title}
              currentId={sessionId}
              showProjectActions={showProjectActions}
              // While the World is on screen this IS its project menu: the Library actions (open the library, share) are here too.
              onExitToLibrary={workspaceSwitcher || worldTools ? onExitToLibrary : undefined}
              onShare={worldTools ? shareRun : undefined}
            /> : undefined}
          />}
          // The prompt's placement control joins the World's ONE row too: the Board now opens in the World's panel, and a prompt
          // docked into the Brain column has no header of its own, so without it there would be no way to float or close it.
          actions={<>{worldToolsSlot}{worldTools ? <>{commandRow}{promptControl}</> : null}{actions}</>}
          tools={worldTools ? undefined : <>
            <StageToolbar onWorld={toWorld} collapsed={collapsed} promptControl={promptControl} />
            {commandRow}
          </>}
          phase={<>
            <PhaseStepper phase={phase} onPhaseChange={setPhase} />
            {pathInChrome && <PhaseNextStep />}
          </>}
          status={<><CanvasSessionPill notice={notice} />{health}</>}
        />
      </div>}
  </>;
}
