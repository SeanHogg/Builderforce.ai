// No `'use client'`: imported only by client components, so it is already on the client side of the boundary.

import { useTranslations } from 'next-intl';
import { PreviewFrame } from '@/components/PreviewFrame';
import { PreviewToolbar } from './PreviewToolbar';
import { DevicePreview } from './DevicePreview';
import { PreviewStatus, type PreviewStatusState } from './PreviewStatus';
import { PreviewChangeToast } from './PreviewChangeToast';
import type { PointAndEdit } from './usePointAndEdit';
import type { ProjectVersions } from './useProjectVersions';
import { PREVIEW_SIZES, usePreviewChrome, type PreviewChrome, type PreviewFraming } from './usePreviewChrome';
import type { RunPhase, RunStep } from './useWorkspaceRun';
import styles from './workspaceChrome.module.css';
import type { WorkspaceId } from '@/lib/workspace/workspaceId';
import type { RunSession } from '@/lib/runTarget/runTarget';
import { AgentsView } from '@/components/workforce/AgentsView';

export type { PreviewFraming };

/**
 * The preview: the running app, framed as a page on the workspace's ground — or, before there is one, a status that
 * says what is happening. Its toolbar (back, forward, restart, the live address, Select to edit, size) is
 * `PreviewToolbar`, drawn above the preview by default, or by the host (the object panel's header) when it passes
 * `hostedToolbar` and the `chrome` it drew it from — never both.
 */
export function PreviewPane({ projectId, projectName, url, phase, step, runnable, onRestart, onOpenVersions, versions, edit, framing, onOpenDevicePanel, agentsSession, chrome: lifted, hostedToolbar = false }: {
  projectId: WorkspaceId;
  /** Names the preview's address (`<project>-preview.builderforce.ai`). */
  projectName: string;
  url: string | undefined;
  phase: RunPhase;
  step: RunStep | null;
  /** Whether the project has anything a preview could start from. */
  runnable: boolean;
  onRestart: () => void;
  /** Opens the project's versions, when it has them (a durable project). */
  onOpenVersions?: () => void;
  /** The project's versions, when it has them: an agent turn landing shows "Preview updated · Undo". */
  versions?: ProjectVersions;
  edit: PointAndEdit;
  framing: PreviewFraming;
  onOpenDevicePanel?: () => void;
  /**
   * The run's session while it holds the manifest's agents. An agents-only app (no page to frame) shows their Agent
   * World as the whole preview; an app with a page offers it beside the page ("Agents").
   */
  agentsSession?: RunSession | null;
  /** The chrome state when the host owns it (so its toolbar can be drawn elsewhere); otherwise the pane keeps its own. */
  chrome?: PreviewChrome;
  /** The host draws the toolbar (in the object panel's header): the pane draws none. */
  hostedToolbar?: boolean;
}) {
  const t = useTranslations('ide');
  const own = usePreviewChrome({ projectId, projectName, url, phase, runnable, onRestart, edit, framing, agentsSession });
  const chrome = lifted ?? own;
  const showAgents = chrome.hasAgents && (!url || chrome.agentsChosen);
  const { bezel, size } = chrome;
  const width = PREVIEW_SIZES.find((s) => s.id === size)?.width ?? '100%';
  const desktop = size === 'desktop';

  const status = showAgents ? null : previewStatusFor({ url, phase, runnable });

  return (
    <div style={{ height: '100%', display: 'flex', flexDirection: 'column', minHeight: 0 }}>
      {!hostedToolbar && <PreviewToolbar chrome={chrome} />}

      {edit.unresolved && (
        <p role="status" style={{ margin: 0, padding: '6px 12px', fontSize: 'var(--font-size-small)', color: 'var(--text-secondary)', background: 'var(--surface-interactive)', borderBottom: '1px solid var(--border-subtle)' }}>
          {t('previewPick.unresolved')}
        </p>
      )}
      <div className={styles.previewStage}>
        {showAgents && agentsSession ? (
          <div style={{ height: '100%', overflow: 'auto' }}>
            <AgentsView projectId={String(projectId)} session={agentsSession} />
          </div>
        ) : bezel ? (
          <DevicePreview url={url} onOpenDevicePanel={onOpenDevicePanel ?? (() => {})} />
        ) : (
          <div className={styles.previewStageInner} data-size={size}>
            <div
              className={styles.previewPage}
              style={{ width }}
              data-desktop={desktop || undefined}
            >
              <PreviewFrame url={url} frameRef={edit.frameRef} />
            </div>
          </div>
        )}
        {!status && versions && <PreviewChangeToast versions={versions} />}
        {status && <PreviewStatus state={status} step={step} projectId={projectId} onRetry={onRestart} onOpenVersions={onOpenVersions} />}
      </div>
    </div>
  );
}

/** Which status (if any) covers the preview. */
function previewStatusFor({ url, phase, runnable }: { url: string | undefined; phase: RunPhase; runnable: boolean }): PreviewStatusState | null {
  if (phase === 'failed' || phase === 'blocked') return phase;
  if (url) return null;
  if (phase === 'starting') return 'starting';
  // Idle with something to run: the auto-runner is about to start it.
  return runnable ? 'starting' : 'empty';
}
