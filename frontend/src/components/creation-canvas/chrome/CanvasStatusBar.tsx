// No 'use client' directive: imported only from inside the `CreationCanvas` client boundary.

import { useTranslations } from 'next-intl';
import { Icon } from '@/components/ui/Icon';
import { RunStatusItem } from '@/components/builder/RunStatusItem';
import { ProblemsStatusItem } from '@/components/builder/WorkspaceStatusItems';
import { useBuildFailures } from '@/components/builder/useBuildFailures';
import workspaceStyles from '@/components/builder/workspaceChrome.module.css';
import { sendWorkspaceCommand, type BottomPanelTab } from '@/lib/workspace/workspaceCommands';
import type { WorkspaceId } from '@/lib/workspace/workspaceId';
import { BrainModelStatus } from './BrainModelStatus';
import styles from '../styles/workspaceViewBar.module.css';

export interface CanvasStatusBarProps {
  /** The session app's workspace id, or null while the board has no app. The failures it records are keyed on it. */
  appId: WorkspaceId | null;
  /** Open the App surface — the terminal and the problems list live in its workspace panel. */
  openApp: () => void;
}

/** The problems count of the session app — its own component because the hook needs an id. */
function AppProblems({ appId, open }: { appId: WorkspaceId; open: () => void }) {
  const failures = useBuildFailures(appId);
  return <ProblemsStatusItem count={failures.length} onOpen={open} />;
}

/**
 * THE STATUS BAR under the stage, for every view that has no workspace panel of its own.
 *
 * The App views (Preview · Code · Data) draw the same facts as the bottom of their workspace
 * (`WorkspaceBottomPanel`: run state, problems, the Brain's model line, the Terminal toggle),
 * because the terminal is a panel of THAT workspace. Board, Runs and Insights have none, and a
 * status bar that vanished with the preview made "is my app running" a question only one view
 * could answer. So this draws the same items — the SAME components, not copies — and the two
 * that act (Problems, Terminal) bring the workspace forward and ask it for that panel
 * (`sendWorkspaceCommand`, delivered once it has mounted).
 *
 * Run state reads `idle` here by construction: the runtime belongs to the App surface's
 * workspace, which is not mounted while another view is open.
 */
export function CanvasStatusBar({ appId, openApp }: CanvasStatusBarProps) {
  const t = useTranslations('creationCanvas.workspaceViews.status');
  const tPanels = useTranslations('builderPanels');
  const show = (panel: BottomPanelTab) => {
    if (appId === null) return;
    openApp();
    sendWorkspaceCommand(appId, { type: 'showPanel', panel }, { whenReady: true });
  };
  return (
    <footer className={styles.statusBar} aria-label={t('label')} data-testid="canvas-status-bar" data-canvas-status-bar="">
      <RunStatusItem phase="idle" />
      {appId === null ? <ProblemsStatusItem count={0} onOpen={openApp} /> : <AppProblems appId={appId} open={() => show('problems')} />}
      <span className={styles.statusSpacer} />
      <BrainModelStatus />
      <button type="button" className={workspaceStyles.statusItem} onClick={() => (appId === null ? openApp() : show('terminal'))}>
        <Icon name="code" size={14} />
        {tPanels('terminal')}
      </button>
    </footer>
  );
}
