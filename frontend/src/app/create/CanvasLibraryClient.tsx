import { useCallback, useContext, useState } from 'react';
import { useTranslations } from 'next-intl';
import { useAuth } from '@/lib/AuthContext';
import { CreationLibraryPanel } from '@/components/creation-sessions/CreationLibraryPanel';
import { LibraryInWorldContext } from '@/components/creation-sessions/libraryInWorld';
import { CreationStarterPanel } from '@/components/creation-sessions/CreationStarterPanel';
import { PendingDraftsNotice } from '@/components/workspace/PendingDraftsNotice';
import { CanvasDeviceBoards } from '@/components/creation-canvas/library/CanvasDeviceBoards';
import { CanvasLibraryHero } from '@/components/creation-canvas/library/CanvasLibraryHero';
import { CanvasRecentProjects } from '@/components/creation-canvas/library/CanvasRecentProjects';
import { useNewCanvas } from '@/components/navigation/useNewCanvas';
import { useBrowserOnline } from '@/hooks/useBrowserOnline';
import { Button } from '@/components/ui';
import styles from './CreateLibrary.module.css';

/**
 * The canvas library — everything this workspace has created, and the ways to
 * start something new.
 *
 * This route used to be `redirect('/dashboard')`, which meant the one navigation
 * item named after the work ("✦ Create") took people to a metrics page. Their
 * canvases did exist, but only inside a sub-tab of a dashboard panel positioned
 * ~1,160px down a pannable infinite board — off-screen, and reachable only by
 * panning. A returning user therefore had no findable route back to the thing
 * they came to continue.
 *
 * The launcher and the session list are the SAME components the dashboard tab
 * renders; this page composes them rather than growing a second copy that would
 * drift.
 *
 * SIGNED OUT, it still renders. It used to bounce to `/login`, which made the
 * library the one place a guest's own boards were guaranteed NOT to be visible —
 * the exact opposite of what the notice below is for. What a guest has is local
 * drafts and a way to start another; the workspace library needs a workspace, so
 * that half is simply absent rather than teased.
 *
 * It is also the composer HOME (the rail's Home link): "What will you build?" sits on top
 * (`CanvasLibraryHero`, which was the Studio home). The workspace library needs a workspace
 * AND the network; wherever it cannot list boards — signed out, signed in without a
 * workspace, or offline — "On this device" (`CanvasDeviceBoards`) lists every board this
 * device holds, each opening from the offline device shell when there is no network, with
 * the start button beside it (`useNewCanvas`, the rail's "New app": a workspace board made
 * on this device first, so it works offline, else a device board). Exactly one of the two
 * lists shows, so no state lists the boards twice or not at all; the workspace library
 * carries the same app + stage filter itself. Durable projects from the old Studio composer
 * follow (`CanvasRecentProjects`).
 */
export default function CanvasLibraryPage() {
  const t = useTranslations('canvasLibrary');
  const { isAuthenticated, hasTenant } = useAuth();
  const online = useBrowserOnline();
  const workspaceLibrary = isAuthenticated && hasTenant && online;
  const [creating, setCreating] = useState(false);
  // THE "new board" action (the rail's "New app"): a workspace board when there is one — made on
  // this device first, so it works offline — a device board otherwise.
  const { newCanvas } = useNewCanvas();

  // In a World a device board gets its place on the ground first. A workspace's own one that is offline waits for its workspace.
  const world = useContext(LibraryInWorldContext), startInWorld = !(isAuthenticated && hasTenant) && world ? world.start : undefined;

  const newDeviceCanvas = useCallback(async () => {
    if (startInWorld) { startInWorld(); return; }
    setCreating(true);
    if (await newCanvas() === false) setCreating(false);
  }, [newCanvas, startInWorld]);

  return (
    <main style={{ display: 'flex', flexDirection: 'column', gap: 24, padding: 'clamp(16px, 3vw, 28px)', maxWidth: 1400, margin: '0 auto', width: '100%', minWidth: 0, boxSizing: 'border-box' }}>
      <CanvasLibraryHero />

      {!isAuthenticated && (
        <header style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
          <p style={{ margin: 0, color: 'var(--text-secondary)', fontSize: 'var(--font-size-body)', maxWidth: '62ch' }}>
            {t('signedOutSubtitle')}
          </p>
        </header>
      )}

      {/* Account-less boards held in THIS browser: with a workspace, the ones a failed claim left
          behind show above it; without one, "On this device" lists them (once, marked unsaved). */}
      {workspaceLibrary ? (
        <>
          <PendingDraftsNotice />
          <div className={styles.layout}>
            <div className={styles.creationsColumn}>
              <CreationLibraryPanel />
            </div>
            <aside className={styles.launcherColumn}>
              <CreationStarterPanel />
            </aside>
          </div>
        </>
      ) : (
        <>
          <CanvasDeviceBoards />
          <div style={{ display: 'flex' }}>
            <Button variant="primary" loading={creating} onClick={newDeviceCanvas}>
              {t('startLocalCanvas')}
            </Button>
          </div>
        </>
      )}

      <CanvasRecentProjects />
    </main>
  );
}
