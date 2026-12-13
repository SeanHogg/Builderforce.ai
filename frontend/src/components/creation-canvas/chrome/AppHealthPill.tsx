// No 'use client' directive: imported only from inside the `CreationCanvas` client boundary.

import { useTranslations } from 'next-intl';
import { Icon } from '@/components/ui/Icon';
import { RunStatusItem } from '@/components/builder/RunStatusItem';
import { ProblemsStatusItem } from '@/components/builder/WorkspaceStatusItems';
import { useBuildFailures } from '@/components/builder/useBuildFailures';
import workspaceStyles from '@/components/builder/workspaceChrome.module.css';
import type { BottomPanelTab } from '@/lib/workspace/workspaceCommands';
import type { WorkspaceId } from '@/lib/workspace/workspaceId';
import { useCanvasLensScope } from '../canvasRuntimeContext';
import { openAppPanel } from './openAppPanel';
import { BrainModelStatus } from './BrainModelStatus';
import { StudioPopover } from './StudioPopover';
import styles from '../styles/studioHeader.module.css';

interface HealthPopoverProps {
  problems: number;
  openPanel: (panel: BottomPanelTab) => void;
}

function HealthPopover({ problems, openPanel }: HealthPopoverProps) {
  const t = useTranslations('creationCanvas.workspaceViews.status');
  const tPanels = useTranslations('builderPanels');
  const summary = problems ? tPanels('problemsCount', { count: problems }) : tPanels('noProblemsShort');
  return (
    <StudioPopover
      label={`${t('label')}: ${summary}`}
      tone={problems ? 'error' : 'ok'}
      trigger={<><Icon name={problems ? 'warning' : 'check'} size={14} /><span className={styles.pillText}>{summary}</span></>}
    >
      {(close) => <div className={styles.healthList}>
        <RunStatusItem phase="idle" />
        <ProblemsStatusItem count={problems} onOpen={() => { close(); openPanel('problems'); }} />
        <BrainModelStatus />
        <button type="button" className={workspaceStyles.statusItem} onClick={() => { close(); openPanel('terminal'); }}>
          <Icon name="code" size={14} />
          {tPanels('terminal')}
        </button>
      </div>}
    </StudioPopover>
  );
}

/** The problems count of the session app — its own component because the hook needs an id. */
function AppHealth({ appId, openPanel }: { appId: WorkspaceId; openPanel: HealthPopoverProps['openPanel'] }) {
  const failures = useBuildFailures(appId);
  return <HealthPopover problems={failures.length} openPanel={openPanel} />;
}

/**
 * THE APP'S HEALTH in the header, for every view that has no workspace panel of its own.
 *
 * The App views (Preview · Code · Data) draw the same facts as the bottom of their workspace
 * (`WorkspaceBottomPanel`). Board, Runs and Insights have none, so this holds the same items —
 * the SAME components, not copies — and the two that act (Problems, Terminal) bring the
 * workspace forward and ask it for that panel (`openAppPanel`, delivered once it has
 * mounted). Run state reads `idle` by construction: the runtime belongs to the App surface's
 * workspace, which is not mounted while another view is open. The session app's workspace id (null while the board has no
 * app) keys the failures it records; `showApp` opens the App surface, where the terminal and the problems list live.
 */
export function AppHealthPill() {
  const { sessionApp, showApp: openApp } = useCanvasLensScope();
  const appId = sessionApp.app?.store.id ?? null;
  if (appId === null) return <HealthPopover problems={0} openPanel={openApp} />;
  const openPanel = (panel: BottomPanelTab) => openAppPanel(appId, openApp, panel);
  return <AppHealth appId={appId} openPanel={openPanel} />;
}
