import type { ReactNode } from 'react';
import type { CanvasSurfaceId } from '@/lib/canvasSurfaces';
import { CanvasPhoneAppBar } from '../CanvasPhoneAppBar';
import { CanvasSurfaceStrip } from '../CanvasSurfaceStrip';
import { CanvasSessionPill } from '../CanvasSessionPill';
import { PhaseStepper } from '../phase/PhaseStepper';
import { PhaseNextStep } from '../phase/PhaseNextStep';
import { StudioPersistence } from './StudioHeaderActions';
import { StudioHeader } from './StudioHeader';
import { StudioBreadcrumb } from './StudioBreadcrumb';
import { ProjectSwitcher } from './ProjectSwitcher';
import { StageToolbar } from './StageToolbar';
import { WorkspaceViewBar } from './WorkspaceViewBar';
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
  surface: CanvasSurfaceId;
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
  prove?: CanvasSessionActionHandler;
  /** The session the project switcher marks as current; null where a host owns navigation. */
  sessionId?: string | null;
  /** The prompt's placement control, when this view lets the reader move the prompt. */
  promptControl?: ReactNode;
}

/** Desktop and phone each mount their own controls and measure the space they occupy. */
export function CanvasTopChrome({ worldTools, phoneViewport, topChromeRef, title, surface, setSurface, collapsed, roster, share, inviteMenu, boardMenu, onExitToLibrary, notice, health, actions, workspaceSwitcher, commands, secondaryActions, showProjectActions, prove, sessionId, promptControl }: CanvasTopChromeProps) {
  const phaseValue = useCanvasPhase();
  // The Room says it in its scene (its sign station); everywhere else the chrome does.
  const pathInChrome = !useCanvasSurfaceDefinition().phasePathInScene;
  const worldToolsMount = useWorldHeaderToolsMount();
  if (!phaseValue) return null;
  // ONE header: while the World is on screen its tools (Views, Search, More) sit in this bar, at its end as in the mockup.
  const worldToolsSlot = worldTools && worldToolsMount ? <div ref={worldToolsMount} className={headerStyles.worldTools} data-testid="canvas-world-tools" /> : null;
  const { phase, setPhase } = phaseValue;
  // The commands (people, undo / redo, views, full screen): their own row under the header, but while the World is on screen
  // they join the header's actions so the World gets ONE header row, as in the mockup (its own tools sit there too).
  const commandRow = <>{secondaryActions}{commands}</>;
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
      {/* THE PHONE'S APP CHROME — a 52px canvas app bar over a worded surface strip,
          drawn in place of the shell's header on a stage route (`AppShell`,
          `data-phone-chrome="stage"`). Stands down above 767px, where the floating cards
          below are the chrome instead. See `CanvasPhoneAppBar` for what is on it.

          The ref measures the bar AND the strip together — everything below has to clear
          both — and exactly one of this wrapper and the desktop card is ever handed it,
          because the other is `display:none` and a hidden box measures zero. */}
      <div
        ref={phoneViewport ? topChromeRef : undefined}
        className={styles.canvasPhoneChrome}
      >
        <CanvasPhoneAppBar
          title={title}
          phase={phase}
          onPhaseChange={setPhase}
          surface={surface}
          onSurfaceChange={setSurface}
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
        <CanvasSurfaceStrip surface={surface} onChange={setSurface} />
        {phoneViewport && !worldTools && <WorkspaceViewBar surface={surface} setSurface={setSurface} collapsed={collapsed} />}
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
          actions={<>{worldToolsSlot}{worldTools ? commandRow : null}{actions}</>}
          tools={worldTools ? undefined : <>
            <StageToolbar phase={phase} surface={surface} setSurface={setSurface} collapsed={collapsed} promptControl={promptControl} prove={prove} />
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
