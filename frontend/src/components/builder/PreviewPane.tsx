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
import type { PreviewPhase, RunStep } from './useWorkspaceRun';
import styles from './workspaceChrome.module.css';
import type { WorkspaceId } from '@/lib/workspace/workspaceId';

export type { PreviewFraming };

/**
 * The preview: the running app, framed as a page on the workspace's ground — or, before there is one, a status that
 * says what is happening. Its toolbar (back, forward, restart, the live address, Select to edit, size) is
 * `PreviewToolbar`, drawn above the preview by default, or by the host (the object panel's header) when it passes
 * `hostedToolbar` and the `chrome` it drew it from — never both.
 */
export function PreviewPane({ projectId, projectName, url, phase, step, runnable, elsewhere = false, stopped = false, onRestart, onOpenVersions, versions, edit, framing, onOpenDevicePanel, hasAgents, onOpenAgents, chrome: lifted, hostedToolbar = false }: {
  projectId: WorkspaceId;
  /** Names the preview's address (`<project>-preview.builderforce.ai`). */
  projectName: string;
  url: string | undefined;
  phase: PreviewPhase;
  step: RunStep | null;
  /** Whether the project has anything a preview could start from. */
  runnable: boolean;
  /** Another app has the tab's one runtime (`useRuntimeElsewhere`): while this one is not running, that is why. */
  elsewhere?: boolean;
  /** It ran here and was stopped: a person starts it again. */
  stopped?: boolean;
  onRestart: () => void;
  /** Opens the project's versions, when it has them (a durable project). */
  onOpenVersions?: () => void;
  /** The project's versions, when it has them: an agent turn landing shows "Preview updated · Undo". */
  versions?: ProjectVersions;
  edit: PointAndEdit;
  framing: PreviewFraming;
  onOpenDevicePanel?: () => void;
  hasAgents?: boolean;
  onOpenAgents?: () => void;
  /** The chrome state when the host owns it (so its toolbar can be drawn elsewhere); otherwise the pane keeps its own. */
  chrome?: PreviewChrome;
  /** The host draws the toolbar (in the object panel's header): the pane draws none. */
  hostedToolbar?: boolean;
}) {
  const t = useTranslations('ide');
  const own = usePreviewChrome({ projectId, projectName, url, phase, runnable, onRestart, edit, framing, hasAgents });
  const chrome = lifted ?? own;
  const { bezel, size } = chrome;
  const width = PREVIEW_SIZES.find((s) => s.id === size)?.width ?? '100%';
  const desktop = size === 'desktop';

  const status = previewStatusFor({ url, phase, runnable, elsewhere, stopped });

  return (
    <div style={{ height: '100%', display: 'flex', flexDirection: 'column', minHeight: 0 }}>
      {!hostedToolbar && <PreviewToolbar chrome={chrome} onOpenAgents={onOpenAgents} />}

      {edit.unresolved && (
        <p role="status" style={{ margin: 0, padding: '6px 12px', fontSize: 'var(--font-size-small)', color: 'var(--text-secondary)', background: 'var(--surface-interactive)', borderBottom: '1px solid var(--border-subtle)' }}>
          {t('previewPick.unresolved')}
        </p>
      )}
      <div className={styles.previewStage} data-hosted={hostedToolbar || undefined}>
        {url && (bezel ? (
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
        ))}
        {!status && versions && <PreviewChangeToast versions={versions} />}
        {status && <PreviewStatus state={status} step={step} projectId={projectId} onRetry={onRestart} onOpenVersions={onOpenVersions} onOpenAgents={hasAgents ? onOpenAgents : undefined} />}
      </div>
    </div>
  );
}

/** Which status (if any) covers the preview. */
function previewStatusFor({ url, phase, runnable, elsewhere, stopped }: { url: string | undefined; phase: PreviewPhase; runnable: boolean; elsewhere: boolean; stopped: boolean }): PreviewStatusState | null {
  if (phase === 'failed' || phase === 'blocked' || phase === 'noWebPreview') return phase;
  if (url) return null;
  if (phase === 'starting') return 'starting';
  if (!runnable) return 'empty';
  // Idle with something to run: another app has the runtime, this one was stopped, or the auto-runner is about to start it.
  return elsewhere ? 'elsewhere' : stopped ? 'stopped' : 'starting';
}
