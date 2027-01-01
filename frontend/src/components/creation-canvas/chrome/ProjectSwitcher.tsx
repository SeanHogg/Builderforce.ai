// No 'use client' directive: rendered only inside the `CreationCanvas` client boundary.
import { canvasSessionPath } from '@/lib/canvas/canvasHost';
import Link from 'next/link';
import { useCallback, useState, type ReactNode } from 'react';
import { CanvasAppPanel } from '@/components/apps/CanvasAppPanel';
import { useTranslations } from 'next-intl';
import { HeaderFold, useHeaderFolded } from '@builderforce/knowledge-graph-view';
import { Icon } from '@/components/ui/Icon';
import { useNewCanvas } from '@/components/navigation/useNewCanvas';
import { useRecentBoards } from '@/components/navigation/useRecentBoards';
import { useOptionalProjectScope } from '@/lib/ProjectScopeContext';
import { useCanvasBoardBridge } from '../canvasBoardBridge';
import { StudioPopover } from './StudioPopover';
import { useRegisterWorldProjectMenu, useWorldProjectSites } from './worldHeaderTools';
import styles from '../styles/studioHeader.module.css';
import headerStyles from '../styles/sessionHeader.module.css';

export interface ProjectSwitcherProps {
  /** The open session; null over the whole World, where none is. */
  currentId: string | null;
  showProjectActions?: boolean;
  onExitToLibrary?: () => void;
  /** Share this session — the World's project menu has it in its Library section, so it is offered here while the World is on screen. */
  onShare?: () => void;
  /** The workspace picker, where this page has one: the first thing in the menu. */
  workspace?: ReactNode;
}

/** How many boards the menu lists; the library holds the rest. */
const SWITCHER_LIMIT = 8;

/** Mounted only while the menu is open, so nothing is fetched until somebody asks. */
function SwitcherList({ currentId, close, onExitToLibrary, onShare }: { currentId: string | null; close: () => void; onExitToLibrary?: () => void; onShare?: () => void }) {
  const t = useTranslations('creationCanvas.studioHeader');
  const projectId = useOptionalProjectScope()?.currentProjectId ?? null;
  const { entries, loading, failed } = useRecentBoards(projectId);
  const { newCanvas } = useNewCanvas(close);
  const shown = entries.slice(0, SWITCHER_LIMIT);
  return <div className={styles.switcherList}>
    <strong>{t('yourApps')}</strong>
    {failed && <p role="alert">{t('loadFailed')}</p>}
    {!loading && !failed && shown.length === 0 && <p>{t('noApps')}</p>}
    {shown.map((entry) => <Link
      key={entry.id}
      href={canvasSessionPath(entry.id)}
      className={styles.switcherRow}
      aria-current={entry.id === currentId ? 'page' : undefined}
      onClick={close}
    >{entry.title}</Link>)}
    <WorldSites close={close} />
    <button type="button" className={styles.switcherRow} onClick={newCanvas}><Icon name="plus" size={14} />{t('newApp')}</button>
    {onShare && <button type="button" className={styles.switcherRow} data-testid="project-switcher-share" onClick={() => { close(); onShare(); }}><Icon name="share-canvas" size={14} />{t('share')}</button>}
    {onExitToLibrary && <button type="button" className={styles.switcherRow} onClick={() => { close(); onExitToLibrary(); }}>{t('back')}</button>}
  </div>;
}

/** The World's sites (each reviewed folder is one), while the World is on screen: picking one flies the world to it. */
function WorldSites({ close }: { close: () => void }) {
  const sites = useWorldProjectSites();
  if (!sites || sites.sites.length === 0) return null;
  return <div role="group" aria-label={sites.heading} data-testid="project-switcher-sites">
    <strong>{sites.heading}</strong>
    {sites.sites.map((site) => <button
      key={site.rootId}
      type="button"
      className={styles.switcherRow}
      aria-current={site.rootId === sites.current ? 'true' : undefined}
      onClick={() => { sites.selectRoot(site.rootId); close(); }}
    ><Icon name="globe" size={14} />{site.title}</button>)}
  </div>;
}

/**
 * THE PROJECT MENU, the header's first part: the project's name, and behind it the workspace, your other apps, this project's sites,
 * a new one and the library. With no project chosen it says so: the session's own name stands once, where you are. While the World
 * is on screen it is also the World's (`pop:proj`).
 */
export function ProjectSwitcher({ currentId, showProjectActions, onExitToLibrary, onShare, workspace }: ProjectSwitcherProps) {
  const t = useTranslations('creationCanvas.studioHeader');
  const scope = useTranslations('projectScope');
  const name = useOptionalProjectScope()?.currentProject?.name ?? scope('allProjects');
  const awaitingServer = useCanvasBoardBridge()?.awaitingServer;
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [open, setOpen] = useState(false);
  useRegisterWorldProjectMenu(useCallback(() => setOpen(true), []));
  return <span className={headerStyles.project} data-testid="project-menu"><StudioPopover dismissible={!drawerOpen}
    open={open}
    onOpenChange={setOpen}
    label={t('projectSwitcher', { title: name })}
    align="start"
    trigger={<><strong className="lbl">{name}</strong><Icon name="chevron-down" size={12} /></>}
  >
    {(close) => <>
      <HeaderFold onLeave={close} />
      {workspace && <div className={headerStyles.workspace}>{workspace}</div>}
      <SwitcherList currentId={currentId} close={close} onExitToLibrary={onExitToLibrary} onShare={onShare} />
      {showProjectActions && (
        <CanvasAppPanel sessionId={awaitingServer ? null : currentId} onOpenChange={(next) => { setDrawerOpen(next); if (!next) close(); }} />
      )}
    </>}
  </StudioPopover></span>;
}

/** The first part where a host keeps its own sessions: the workspace picker, and on a phone the menu what the header folds stands in. */
export function HostedProject({ title, workspace }: { title: string; workspace?: ReactNode }) {
  const t = useTranslations('creationCanvas.studioHeader');
  const folded = useHeaderFolded();
  return <>
    {workspace}
    {folded && <span className={headerStyles.project}><StudioPopover label={t('projectSwitcher', { title })} align="start" trigger={<><strong className="lbl">{title}</strong><Icon name="chevron-down" size={12} /></>}>
      {(close) => <HeaderFold onLeave={close} />}
    </StudioPopover></span>}
  </>;
}
