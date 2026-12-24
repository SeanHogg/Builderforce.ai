/*
 * No `'use client'` here on purpose. This is imported only by `CreationCanvas.tsx`, which
 * already declares the boundary, so a directive would mark a second entry point that does
 * not exist — and `check-frontend-architecture` counts directives, not components.
 */
import { recordedFailure } from '@/lib/reportError';
import { useEffect, useMemo, useRef, useState } from 'react';
import dynamic from 'next/dynamic';
import { useTranslations } from 'next-intl';
import { ChunkErrorBoundary } from '@/components/ChunkErrorBoundary';
import { useStoreFiles } from '@/components/builder/useStoreFiles';
import { canvasAppFiles } from '@/lib/canvasApp';
import { appCardSignature, type SessionApp } from '@/lib/canvasSessionApp';
import type { ProjectModality } from '@/lib/modality';
import { CanvasAppStart } from './CanvasAppStart';
import type { CanvasProjectStarter } from '@builderforce/ide-templates/project-types';
import type { CanvasSessionAppActions } from './hooks/useCanvasSessionApp';
import styles from './styles/surfaces.module.css';
import panelStyles from './stage/objectHost.module.css';
import type { CreationNodeData } from './types';

// The editor, the runtime client and the panels are the heaviest code on the canvas, and
// most boards never open App — so they load when it opens, not with the board.
function AppLoading() {
  const t = useTranslations('creationCanvas.surface.app');
  return <div className={styles.appEmpty} role="status"><strong>{t('loading')}</strong></div>;
}

const CanvasAppWorkspace = dynamic(() => import('./CanvasAppWorkspace').then((module) => module.CanvasAppWorkspace), { ssr: false, loading: AppLoading });

/**
 * The session's app — the App surface.
 *
 * ── WHAT IT RUNS ─────────────────────────────────────────────────────────────────
 * The real Builder workspace (files, the in-browser runtime, terminal, database,
 * publishing), embedded in the canvas's own chrome — see `CanvasAppWorkspace`. It used to
 * run the board's code cards as one inlined document in an opaque frame, which could show
 * a front end and could only NAME a server. That runner is gone; the cards are now brought
 * into the app's files instead (below), where the runtime can run all of them.
 *
 * ── WHICH APP ────────────────────────────────────────────────────────────────────
 * The session's primary Builder object (`lib/canvasSessionApp.ts`). A board with none is
 * offered a choice of what to make — unless it already holds code cards, in which case an
 * app is created for them without asking, because those cards ARE the app the person
 * opened this surface to run.
 *
 * ── THE BOARD'S CODE CARDS ───────────────────────────────────────────────────────
 * Brought in silently while the surface is open: on arrival, and again whenever a card is
 * added or edited, so a card Brain writes on the board shows up in the running app.
 *
 * ── NO ACCOUNT ───────────────────────────────────────────────────────────────────
 * The same workspace, over files held in this browser. "Keep your work" makes the board
 * durable, and the session's app follows it into a real project.
 */
export interface CanvasAppSurfaceProps {
  nodes: ReadonlyArray<{ id: string; data: CreationNodeData }>;
  session: CanvasSessionAppActions;
  persistence: 'local' | 'server';
  /** What the board is called — the name an app created from here starts with. */
  sessionTitle: string;
  /** The lens that opened this surface is creating the board's app (`useCanvasEntryApp`):
   *  say so rather than offering the chooser it is about to make moot. */
  entryAppPending?: boolean;
  onStartProject?: (kind: CanvasProjectStarter['kind'], title: string) => void;
}

/** Always shown inside the World's object panel (`ObjectPanel`, kept alive by `ObjectKeepAlive`), whose header carries the way back and the controls. */
export function CanvasAppSurface({ nodes, session, persistence, sessionTitle, entryAppPending = false, onStartProject }: CanvasAppSurfaceProps) {
  const t = useTranslations('creationCanvas.surface.app');
  const { app, apps, createApp, importCards, selectApp, startingNew } = session;
  // Recomputed only when a card's content changes, never on a drag (see `appCardSignature`).
  const cards = appCardSignature(nodes);
  // eslint-disable-next-line react-hooks/exhaustive-deps -- `cards` is the dependency: it changes exactly when these cards do.
  const hasCodeCards = useMemo(() => canvasAppFiles(nodes).length > 0, [cards]);
  const title = sessionTitle.trim() || t('defaultAppTitle');

  // A board of code cards and no app: make the app those cards are, once.
  const autoCreated = useRef(false);
  useEffect(() => {
    if (app || !hasCodeCards || autoCreated.current) return;
    autoCreated.current = true;
    void createApp({ title, modality: 'designer' }).catch(() => { autoCreated.current = false; });
  }, [app, hasCodeCards, createApp, title]);

  // New or edited code cards follow the app while it is open.
  // Read through a ref: `app` is a fresh object on every board change, and keying the
  // import on it would run a pass on every drag. Its id and the cards are what matter.
  const appRef = useRef(app);
  useEffect(() => { appRef.current = app; });
  const appId = app?.nodeId ?? null;
  useEffect(() => {
    if (appRef.current) void importCards(appRef.current);
  }, [appId, cards, importCards]);

  const create = async (modality: ProjectModality) => { await createApp({ title, modality }); };

  // EACH SITE IS ITS OWN. A site stays collapsed (not mounted, so not running) until it is opened; once opened it
  // stays mounted behind whichever site is shown, so switching sites never stops the one left.
  const [openedIds, setOpenedIds] = useState<readonly string[]>([]);
  useEffect(() => {
    if (appId && !openedIds.includes(appId)) setOpenedIds((ids) => [...ids, appId]);
  }, [appId, openedIds]);
  const mounted = apps.filter((candidate) => candidate.nodeId === appId || openedIds.includes(candidate.nodeId));

  const start = (
    <CanvasAppStart
      durable={persistence === 'server'}
      onCreate={create}
      onStartProject={onStartProject}
      onStartKit={async (kitId, kitTitle) => { await createApp({ title: kitTitle, modality: 'designer', kitId }); }}
    />
  );
  // "New app" asked from the world: the choice shows over the apps already made, which stay mounted (and running) behind it.
  const showStart = !app || startingNew;
  return (
    <section className={panelStyles.surface} data-testid="canvas-app-surface" aria-label={t('regionLabel')}>
      <div className={styles.appSurfaceBody}>
        {app && mounted.map((candidate) => {
          const active = !startingNew && candidate.nodeId === app.nodeId;
          return (
            <div key={candidate.nodeId} className={panelStyles.siteSlot} data-active={active} data-testid={`site-slot-${candidate.nodeId}`}>
              <SessionAppWorkspace app={candidate} apps={apps} onSelectApp={selectApp} active={active} />
            </div>
          );
        })}
        {showStart && (!app && (hasCodeCards || entryAppPending)
          ? <div className={styles.appEmpty} role="status"><strong>{t('preparing')}</strong></div>
          : start)}
      </div>
    </section>
  );
}

/** One app's workspace, once its files are read. Keyed by store, so switching apps remounts. */
function SessionAppWorkspace({ app, apps, onSelectApp, active }: { app: SessionApp; apps: readonly SessionApp[]; onSelectApp: (nodeId: string) => void; active: boolean }) {
  const t = useTranslations('creationCanvas.surface.app');
  // Fetch the workspace chunk alongside the file list. The dynamic boundary
  // handles a failed import when it renders.
  useEffect(() => { void import('./CanvasAppWorkspace').catch(recordedFailure('Preloading the canvas app workspace', undefined)); }, []);
  const { files, error } = useStoreFiles(app.store, t('loadFailed'));
  if (error) return <div className={styles.appEmpty} role="alert"><strong>{error}</strong></div>;
  if (!files) return <AppLoading />;
  return (
    <ChunkErrorBoundary>
      <CanvasAppWorkspace key={String(app.store.id)} app={app} initialFiles={files} apps={apps} onSelectApp={onSelectApp} active={active} />
    </ChunkErrorBoundary>
  );
}
