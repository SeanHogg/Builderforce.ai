import type { CSSProperties, ReactNode } from 'react';
import { HeaderCrumbs, WorldHeader, type WorldBrain } from '@builderforce/knowledge-graph-view';
import { useAgentWorldCopy } from '@/lib/knowledge/useAgentWorldCopy';
import type { CanvasSurfaceId } from '@/lib/canvasSurfaces';
import { CanvasSessionPill } from '../CanvasSessionPill';
import { ProjectSwitcher } from './ProjectSwitcher';
import { StageToolbar } from './StageToolbar';
import { useWorldHeaderToolsMount } from './worldHeaderTools';
import styles from '../styles/sessionHeader.module.css';

export interface CanvasTopChromeProps {
  /** The World is on stage: it draws where you are and what needs you into this header, and holds every tool itself. */
  worldTools?: boolean;
  /** Publishes `--canvas-top-chrome-space`. */
  topChromeRef: (node: HTMLElement | null) => void;
  /** The session's name. */
  title: string;
  setSurface: (surface: CanvasSurfaceId) => void;
  /** The tools of a surface drawn on its own are folded. */
  collapsed: boolean;
  /** Saved, people and Share (`SessionHeaderParts`). */
  session: ReactNode;
  brain?: WorldBrain | undefined;
  /** Opens Share, from the project menu too; absent ⇒ it is not offered. */
  onShare?: (() => void) | undefined;
  onExitToLibrary?: (() => void) | undefined;
  /** The workspace picker, the first thing in the project menu. */
  workspaceSwitcher?: ReactNode;
  showProjectActions?: boolean;
  /** The session the project menu marks as current; null where a host owns navigation. */
  sessionId?: string | null;
  /** Sheets the header's buttons open (the invite sheet). */
  sheets?: ReactNode;
  /** The commands of a surface drawn on its own, in its row under the header. */
  commands?: ReactNode;
  /** The prompt's placement control, for a surface drawn on its own. */
  promptControl?: ReactNode;
  notice: string;
  /** The app's health (`AppHealthPill`). */
  health?: ReactNode;
}

/** The World's parts are laid out by the header itself, as if this box were not there. */
const IN_ROW: CSSProperties = { display: 'contents' };

/**
 * THE PAGE'S HEADER: the World's own ONE header (`WorldHeader`), the same on a phone: project, where you are, saved, what needs
 * you, people, Share and Brain, and nothing else. What acts on the World stands in the World. Only a surface drawn on its own, with
 * no World behind it to hold its tools, has a row of them under it.
 */
export function CanvasTopChrome({ worldTools, topChromeRef, title, setSurface, collapsed, session, brain, onShare, onExitToLibrary, workspaceSwitcher, showProjectActions, sessionId, sheets, commands, promptControl, notice, health }: CanvasTopChromeProps) {
  const copy = useAgentWorldCopy();
  const worldToolsMount = useWorldHeaderToolsMount();
  const toWorld = () => setSurface('room');
  return <div ref={topChromeRef} className={styles.region} data-testid="canvas-header" data-menus="down">
    <WorldHeader
      copy={copy}
      project={sessionId
        ? <ProjectSwitcher title={title} currentId={sessionId} workspace={workspaceSwitcher} showProjectActions={showProjectActions} onExitToLibrary={onExitToLibrary} onShare={onShare} />
        : workspaceSwitcher}
      place={worldTools && worldToolsMount
        ? <div ref={worldToolsMount} style={IN_ROW} data-testid="canvas-world-tools" />
        : <HeaderCrumbs label={copy.location} crumbs={[{ id: 'world', name: copy.worldCrumb, title: copy.worldCrumbTitle, go: toWorld }, { id: 'session', name: title }]} />}
      session={session}
      brain={brain}
    />
    {!worldTools && <div className={styles.surfaceRow} data-testid="canvas-surface-row">
      <StageToolbar onWorld={toWorld} collapsed={collapsed} promptControl={promptControl} />
      {commands}
    </div>}
    {sheets && <div className={styles.sheets}>{sheets}</div>}
    <div className={styles.notes}><CanvasSessionPill notice={notice} />{health}</div>
  </div>;
}
