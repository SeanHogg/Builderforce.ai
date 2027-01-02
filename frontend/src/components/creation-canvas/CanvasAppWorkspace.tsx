/*
 * No `'use client'` here, for the reason `CanvasAppSurface.tsx` gives: it is imported only
 * from inside the `CreationCanvas` client boundary.
 */
import { useCallback, useEffect, useMemo, useRef } from 'react';
import Link from 'next/link';
import { usePathname, useSearchParams } from 'next/navigation';
import { canvasChatHref, canvasChatLinkFrom, canvasPublishLinkFrom } from '@/lib/canvas/canvasDeepLink';
import { useTranslations } from 'next-intl';
import { Icon } from '@/components/ui/Icon';
import { VoiceGenerateButton } from '@/components/builder/VoiceGenerateButton';
import { DownloadProjectButton } from '@/components/builder/DownloadProjectButton';
import { WorkspaceCenter } from '@/components/builder/WorkspaceCenter';
import { WorkspaceOverlays } from '@/components/builder/WorkspaceOverlays';
import { WorkspaceSidePanels } from '@/components/builder/WorkspaceSidePanels';
import { useArtifactReviews } from '@/components/builder/useArtifactReviews';
import { useWorkspaceBrainActions } from '@/components/builder/useWorkspaceBrainActions';
import { useBuilderWorkspace } from '@/components/builder/useBuilderWorkspace';
import { useApplyRequestedReading } from './useApplyRequestedReading';
import { useLatestRef } from './hooks/useLatestRef';
import { PreviewToolbar } from '@/components/builder/PreviewToolbar';
import { ProblemsFootItem } from '@/components/builder/ProblemsFootItem';
import { useObjectPanelOpen } from './stage/objectPanelOpen';
import { useSiteRun } from './hooks/useSiteRun';
import { sendWorkspaceCommand } from '@/lib/workspace/workspaceCommands';
import { playSession } from '@/lib/workspace/workspacePlay';
import { claimScheduledRun, runScheduledPlay, scheduledRunFrom, SCHEDULED_RUN_GLOBAL } from '@/lib/workspace/scheduledPlay';
import { scheduledRunPorts } from '@/lib/workspace/scheduledRunPorts';
import { enterCloudScheduledRun, runCloudScheduleDue } from '@/lib/runTarget/cloudScheduleHost';
import type { SessionApp } from '@/lib/canvasSessionApp';
import type { FileEntry } from '@/lib/types';
import { CanvasBarGroup } from './CanvasBarGroup';
import { useCanvasSurfaceActions } from './canvasSurfaceActions';
import { useCanvasActionGroup } from './canvasActionsContext';
import { useCanvasSync } from './canvasRuntimeContext';
import { useCanvasSessionControls, useCanvasSessionFacts } from './chrome/canvasSessionContext';
import styles from './styles/surfaces.module.css';
import chromeStyles from './styles/chrome.module.css';
import shellStyles from './CreationCanvas.module.css';

export interface CanvasAppWorkspaceProps {
  app: SessionApp;
  initialFiles: FileEntry[];
  /** Every app on the board — the switcher appears only when there is more than one. */
  apps: readonly SessionApp[];
  onSelectApp: (nodeId: string) => void;
  /** This site is the one shown in the object panel. A site opened earlier stays mounted (and running) behind it
   *  and does not publish its controls into the panel's header. */
  active: boolean;
}

/**
 * The Builder workspace as the canvas App surface lays it out.
 *
 * Same workspace as Studio (`useBuilderWorkspace` and its shared regions) — the real files,
 * the in-browser runtime, the terminal, the database and publishing — inside the canvas's
 * OWN chrome. So there is no workspace header and no docked Brain: the canvas Brain is the
 * one that talks, through the build tools bound to this app, and this layout's controls go
 * into the ONE session bar the way every surface's do (`useCanvasSurfaceActions`).
 *
 * The shell's colour tokens the workspace regions use are remapped onto the canvas's own
 * palette by `.appWorkspace`, so the workspace reads as part of the canvas in light and dark.
 */
export function CanvasAppWorkspace({ app, initialFiles, apps, onSelectApp, active }: CanvasAppWorkspaceProps) {
  const t = useTranslations('creationCanvas.surface.app');
  const tViews = useTranslations('creationCanvas.workspaceViews');
  const pathname = usePathname();
  const query = useSearchParams();
  const search = query.toString();
  const scheduled = useMemo(() => scheduledRunFrom(search), [search]);
  const ws = useBuilderWorkspace({ store: app.store, name: app.title, modality: app.modality, initialFiles, autoRun: !scheduled, siteId: app.nodeId });
  const { runner, store, modalityDef, modalityCopy, livePreview } = ws;
  const reviews = useArtifactReviews(app.binding?.storageProjectId ?? null);
  const appActions = useWorkspaceBrainActions({
    store, application: runner.application, modality: ws.modality, previewUrl: runner.previewUrl, review: reviews, media: ws.media.port,
    targets: { activeFile: ws.editor.activeFile, applyCodeToActiveFile: ws.editor.applyCodeToActiveFile,
      createProjectFile: ws.editor.createProjectFile, setVoiceText: ws.voice.setText },
  });
  const { sessionId, persistence, boardPath } = useCanvasSessionFacts();
  const panelOpen = useObjectPanelOpen();
  const shown = active && panelOpen;
  const { canRun } = useCanvasSessionControls();
  const { boardLoaded, serverRoleResolved } = useCanvasSync();
  const { openWorldAgent: onOpenAgents } = useCanvasActionGroup('brain');
  const filesOpen = ws.railOpen && ws.rightTab === 'files';
  const publishes = ws.rightTabs.includes('publish');
  const publishOpen = ws.railOpen && ws.rightTab === 'publish';
  // The switcher's content, as a value: `apps` is a fresh array on every board change.
  // The voice studio returns a fresh object every render; publishing on its identity would
  // re-render the bar, and with it this workspace, forever. Only what Generate reads matters,
  // and only for a type that has no live preview.
  const voiceState = livePreview ? '' : JSON.stringify([ws.voice.busy, ws.voice.selectedCloneId, ws.voice.text]);
  const appChoices = JSON.stringify(apps.map((candidate) => [candidate.nodeId, candidate.title]));

  // PLAY (`workspacePlay.ts`): the session bar's Run starts the app's services and schedules (the run) AND its workforce —
  // launched in the run this starts, its grant review said in Chat and at the agents' desks, kicked off once accepted.
  // A run that fails or is blocked publishes nothing, so the request lapses. `useAutoRun` starts only the preview.
  const { run: startRun } = runner;
  const play = useCallback(() => {
    playSession(String(store.id), startRun, { siteId: app.nodeId });
  }, [app.nodeId, startRun, store.id]);
  // THIS site's run state and its ONE Play/Stop, keyed by the site's own id (`useSiteRun`).
  const siteRun = useSiteRun({ siteId: app.nodeId, phase: runner.phase, play, stop: runner.stop });

  // A SCHEDULED RUN (`?play=scheduled&run=<id>`, `scheduledPlay.ts`): the headless container's board plays through the
  // same entry, once per run, and reports on the global the container polls. The latest start is read at play time.
  // The run's schedule is built with the cloud ScheduleHost (`cloudScheduleHost.ts`) and its due work fired after Play.
  const startRunRef = useLatestRef(startRun);
  useEffect(() => {
    if (!shown || pathname !== boardPath || !boardLoaded || !serverRoleResolved || !canRun) return;
    if (!scheduled || !claimScheduledRun(scheduled.runId)) return;
    enterCloudScheduledRun(sessionId);
    void runScheduledPlay({
      search,
      play: (options) => playSession(String(store.id), () => startRunRef.current(), { ...options, siteId: app.nodeId }),
      runDue: runCloudScheduleDue,
      ...scheduledRunPorts(sessionId, String(store.id), { siteId: app.nodeId, title: app.title }),
      report: (report) => { (window as unknown as Record<string, unknown>)[SCHEDULED_RUN_GLOBAL] = report; },
    });
  }, [app.nodeId, app.title, boardLoaded, boardPath, canRun, pathname, scheduled, search, serverRoleResolved, sessionId, shown, startRunRef, store.id]);

  // The readings are the view bar's tabs (Preview · Code · Data): it asks, this answers.
  // Only the site on screen, in an open panel, owns the header's controls and the readings requests.
  const publishLink = canvasPublishLinkFrom(query);
  const project = app.binding?.storageProjectId;
  const addressed = project !== undefined && query.get('storageProject') === String(project) && publishLink.openPublish;
  const publishTarget = addressed ? `${project}:${publishLink.prescriptionId ?? ''}` : null;
  const chatId = canvasChatLinkFrom(query).chatId;
  const chatHref = addressed && chatId && project ? canvasChatHref(project, { chatId, ticket: null }) : null;
  const opened = useRef<string | null>(null);
  useEffect(() => {
    if (!publishTarget) { opened.current = null; return; }
    if (!active || opened.current === publishTarget) return;
    opened.current = publishTarget;
    sendWorkspaceCommand(store.id, { type: 'openTab', tab: 'publish' }, { whenReady: true });
  }, [active, publishTarget, store.id]);
  useApplyRequestedReading(ws.centerViews, ws.selectView, shown);

  useCanvasSurfaceActions(() => {
    // The app's panels (Files, Terminal, Download) and its Problems count: in the view bar's App group AND, without the
    // caption row, in the object panel's foot, where Problems (n) and Terminal lead as the mockup has them.
    const terminal = (labelled: boolean) => livePreview && (
      <button type="button" data-labelled={labelled || undefined} aria-label={t('terminal')} title={`${t('terminal')} · ${tViews('terminalShortcut')}`} onClick={() => sendWorkspaceCommand(store.id, { type: 'togglePanel', panel: 'terminal' })}>
        <Icon name="console-reading" size={labelled ? 15 : null} />{labelled && <span>{t('terminal')}</span>}
      </button>
    );
    const panels = (labelledTerminal: boolean) => (
      <div className={styles.segmentedGroup} role="group" aria-label={t('panels')}>
        {labelledTerminal && terminal(true)}
        <button type="button" aria-pressed={filesOpen} aria-label={t('files')} title={t('files')} onClick={() => (filesOpen ? ws.setRailOpen(false) : ws.openRail('files'))}>
          <Icon name="folder" size={15} />
        </button>
        {!labelledTerminal && terminal(false)}
        <DownloadProjectButton store={store} name={app.title} variant="icon" />
      </div>
    );
    const problems = livePreview && <ProblemsFootItem projectId={store.id} />;
    const switcher = apps.length > 1 && (
      <label className={styles.appSwitcher}>
        <span className="sr-only">{t('switchApp')}</span>
        <select value={app.nodeId} onChange={(event) => onSelectApp(event.target.value)} title={t('switchApp')}>
          {apps.map((candidate) => <option key={candidate.nodeId} value={candidate.nodeId}>{candidate.title}</option>)}
        </select>
      </label>
    );
    return {
    appActions,
    // ONE Publish door: the object panel's own Publish ships this site (`SitePublishPanel`),
    // the same flow the Launch place opens (`useSitePublish`) — there is no Publish in the global header.
    publish: publishes ? { run: () => ws.openRail('publish'), active: publishOpen } : undefined,
    kind: modalityCopy.label,
    readings: ws.centerViews.length > 0 ? { available: ws.centerViews, active: ws.centerView } : undefined,
    // The preview address bar already reports the runtime state.
    status: (!livePreview || ws.centerView !== 'preview') && (
      <span className={styles.appAddress} data-running={runner.phase === 'live'} role="status" aria-live="polite">
        {t(`phase.${runner.phase}` as 'phase.idle')}
      </span>
    ),
    run: livePreview ? { phase: siteRun.phase, active: siteRun.active, ...(canRun && { toggle: siteRun.toggle }) } : undefined,
    liveUrl: livePreview ? ws.previewChrome.url ?? null : null,
    previewToolbar: livePreview && ws.centerView === 'preview' ? <PreviewToolbar chrome={ws.previewChrome} onOpenAgents={onOpenAgents} compact /> : undefined,
    foot: (
      <div className={styles.appBarControls}>
        {problems}
        {panels(true)}
        {switcher}
      </div>
    ),
    controls: (
      <CanvasBarGroup caption={t('label')} label={t('regionLabel')}>
        <div className={styles.appBarControls}>
          {/* A type with no live preview (Voice) keeps an explicit button for its one action. */}
          {modalityDef.showRunButton && !livePreview && <VoiceGenerateButton voice={ws.voice} label={modalityCopy.runLabel} />}
          {panels(false)}
          {problems}

          {chatHref && <Link className={chromeStyles.appStudioLink} href={chatHref}>{t('linkedChat')}</Link>}

          {switcher}
          {!ws.durable && <span data-shares-persistence={persistence === 'local' || undefined} className={styles.appLocalBadge} title={t('localHint')}>{t('localBadge')}</span>}
        </div>
      </CanvasBarGroup>
    ),
  }; }, [appActions, modalityCopy.label, canRun, chatHref, runner.phase, siteRun, ws.previewChrome, ws.centerView, ws.centerViews, filesOpen, publishes, publishOpen, appChoices, app.nodeId, app.title, onOpenAgents, store.id, ws.durable, persistence, livePreview, modalityDef.showRunButton, voiceState, ws.selectView, ws.openRail, ws.setRailOpen, onSelectApp, t, tViews], shown);

  return (
    <div className={shellStyles.appWorkspace} data-testid="canvas-app-workspace">
      {reviews.modals}
      <WorkspaceOverlays ws={ws} />
      <WorkspaceCenter ws={ws} hidden={ws.narrow && ws.railOpen} onOpenAgents={onOpenAgents} hosted />
      <WorkspaceSidePanels ws={ws} visible />
    </div>
  );
}
