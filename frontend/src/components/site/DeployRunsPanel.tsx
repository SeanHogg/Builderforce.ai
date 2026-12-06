/**
 * The CI half of "what is deployed": the latest GitHub Actions runs of the site
 * and Worker deploy workflows, their live steps while one is running, and the
 * Worker builds that were actually deployed — any of which can be redeployed.
 *
 * Worker rollback is a `workflow_dispatch` with the chosen commit as `ref`; the
 * server only accepts SHAs it recorded as deployed, so the list below IS the
 * allow-list. A repo whose workflow predates that input answers 409
 * `workflow_outdated`, shown as "update the workflow" rather than a failure.
 *
 * Polls only while a run is queued or in progress, and gates itself on there
 * being something to show, in keeping with the sibling panels.
 */

import { useCallback, useEffect, useState } from 'react';
import { usePolledResource } from '@/hooks/usePolledResource';
import { useTranslations } from 'next-intl';
import { Icon } from '@/components/ui/Icon';
import { InlineConfirmButton } from '@/components/InlineConfirmButton';
import {
  deployRunState,
  fetchDeployRuns,
  isDeployRunActive,
  isDeployWorkflowOutdated,
  redeployWorker,
  type DeployRun,
  type DeployRunState,
  type DeployRunsResult,
  type DeployWorkflow,
} from '@/lib/siteApi';
import { useFormat } from '@/i18n/useFormat';
import { faultMessage } from '@/lib/apiClient';
import { recordedFailure } from '@/lib/reportError';

/** How often an unfinished run is re-read. */
export const DEPLOY_RUNS_POLL_MS = 60_000;

const WORKFLOWS: ReadonlyArray<{ id: DeployWorkflow; labelKey: 'deployRuns.siteWorkflow' | 'deployRuns.workerWorkflow' }> = [
  { id: 'site', labelKey: 'deployRuns.siteWorkflow' },
  { id: 'worker', labelKey: 'deployRuns.workerWorkflow' },
];

const STATE_COLOR: Record<DeployRunState, string> = {
  queued: 'var(--text-muted)',
  in_progress: 'var(--coral-bright)',
  completed: 'var(--text-secondary)',
  success: 'var(--emerald-bright)',
  failure: 'var(--error-text)',
  cancelled: 'var(--text-muted)',
  unknown: 'var(--text-muted)',
};

const shortSha = (sha: string) => sha.slice(0, 7);

const rowStyle = {
  display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' as const,
  padding: '7px 10px', borderRadius: 'var(--radius-md)',
  background: 'var(--bg-elevated)', border: '1px solid var(--border-subtle)',
};
const listStyle = { listStyle: 'none', margin: 0, padding: 0, display: 'flex', flexDirection: 'column' as const, gap: 6 };
const monoStyle = { fontSize: 'var(--font-size-small)', color: 'var(--text-secondary)', fontFamily: 'var(--font-mono, monospace)' };
const metaStyle = { fontSize: 'var(--font-size-eyebrow)', color: 'var(--text-muted)' };
const headingStyle = { fontWeight: 600, fontSize: 'var(--font-size-small)' };

function StateChip({ state }: { state: DeployRunState }) {
  const t = useTranslations('ide');
  return (
    <span style={{ fontSize: 'var(--font-size-eyebrow)', fontWeight: 600, color: STATE_COLOR[state] }}>
      {t(`deployRuns.status.${state}`)}
    </span>
  );
}

function RunRow({ run }: { run: DeployRun }) {
  const t = useTranslations('ide');
  const fmt = useFormat();
  const showSteps = isDeployRunActive(run) && !!run.steps?.length;
  return (
    <li style={{ ...rowStyle, flexDirection: 'column', alignItems: 'stretch' }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
        <StateChip state={deployRunState(run.status, run.conclusion)} />
        {run.sha && <span style={monoStyle}>{shortSha(run.sha)}</span>}
        <span style={{ ...metaStyle, flex: 1, minWidth: 0 }} title={run.createdAt ? fmt.dateTime(run.createdAt) : undefined}>
          {run.createdAt ? fmt.relative(run.createdAt) : '—'}
        </span>
        {run.htmlUrl && (
          <a href={run.htmlUrl} target="_blank" rel="noopener noreferrer" style={{ ...metaStyle, textDecoration: 'underline' }}>
            {t('deployRuns.viewOnGithub')}
          </a>
        )}
      </div>
      {showSteps && (
        <div>
          <div style={metaStyle}>{t('deployRuns.steps')}</div>
          <ol style={{ ...listStyle, gap: 2, marginTop: 4 }}>
            {run.steps!.map((step) => (
              <li key={step.number} style={{ display: 'flex', gap: 8, fontSize: 'var(--font-size-eyebrow)' }}>
                <StateChip state={deployRunState(step.status, step.conclusion)} />
                <span style={{ color: 'var(--text-secondary)' }}>{step.name}</span>
              </li>
            ))}
          </ol>
        </div>
      )}
    </li>
  );
}

interface DeployRunsPanelProps {
  projectId: number;
}

export function DeployRunsPanel({ projectId }: DeployRunsPanelProps) {
  const fmt = useFormat();
  const t = useTranslations('ide');
  const [data, setData] = useState<DeployRunsResult | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(() =>
    // A failed poll keeps the last good read rather than blanking the panel.
    fetchDeployRuns(projectId)
      .catch(recordedFailure('Reading deploy runs', null))
      .then((next) => { if (next) setData(next); }),
  [projectId]);

  useEffect(() => { void load(); }, [load]);

  // Poll only while something is still running, on the one polling primitive (paused while the
  // tab is hidden, stopped on unmount and as soon as the last run completes).
  const active = data?.runs.some(isDeployRunActive) ?? false;
  usePolledResource(load, { intervalMs: DEPLOY_RUNS_POLL_MS, enabled: active, immediate: false, restartKey: projectId });

  const redeploy = useCallback(async (sha: string) => {
    setBusy(sha);
    setError(null);
    setNotice(null);
    try {
      await redeployWorker(projectId, sha);
      setNotice(t('deployRuns.redeployStarted'));
      void load();
    } catch (cause) {
      setError(isDeployWorkflowOutdated(cause) ? t('deployRuns.workflowOutdated') : faultMessage(cause, t('deployRuns.redeployFailed')));
    } finally {
      setBusy(null);
    }
  }, [load, projectId, t]);

  if (!data) return null;
  if (!data.runs.length && !data.workerReleases.length) {
    // Nothing to show — say why only when it is the provider, never for "no repo".
    return data.reason === 'provider_unsupported'
      ? <div style={metaStyle}>{t('deployRuns.providerUnsupported')}</div>
      : null;
  }

  return (
    <div style={{ borderTop: '1px solid var(--bf-border)', paddingTop: 12, display: 'flex', flexDirection: 'column', gap: 10 }}>
      <div style={{ fontWeight: 600, fontSize: 'var(--font-size-body)' }}><Icon source="🚀" size="1em" /> {t('deployRuns.title')}</div>

      {WORKFLOWS.map(({ id, labelKey }) => {
        const runs = data.runs.filter((run) => run.workflow === id);
        return (
          <section key={id} style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
            <div style={headingStyle}>{t(labelKey)}</div>
            {runs.length ? (
              <ul style={listStyle}>
                {runs.map((run, index) => <RunRow key={run.id ?? `${id}-${index}`} run={run} />)}
              </ul>
            ) : (
              <div style={metaStyle}>{t('deployRuns.empty')}</div>
            )}
          </section>
        );
      })}

      {data.workerReleases.length > 0 && (
        <section style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
          <div style={headingStyle}>{t('deployRuns.workerReleases')}</div>
          <ul style={listStyle}>
            {data.workerReleases.map((release) => (
              // A rollback re-records the same commit, so the sha alone is not unique.
              <li key={`${release.sha}-${release.deployedAt}`} style={rowStyle}>
                <span style={monoStyle}>{shortSha(release.sha)}</span>
                <span style={{ ...metaStyle, flex: 1, minWidth: 0 }}>{fmt.dateTime(release.deployedAt)}</span>
                <InlineConfirmButton
                  onConfirm={() => redeploy(release.sha)}
                  confirmLabel={t('deployRuns.confirmRedeploy')}
                  hint={t('deployRuns.confirmRedeployHint')}
                  disabled={busy !== null}
                  style={{
                    padding: '4px 10px', fontSize: 'var(--font-size-eyebrow)', fontWeight: 600, minHeight: 28,
                    borderRadius: 'var(--radius-md)', border: '1px solid var(--border-subtle)',
                    background: 'var(--bg-deep)', color: 'var(--text-secondary)',
                    cursor: busy ? 'wait' : 'pointer',
                  }}
                >
                  {busy === release.sha ? t('deployRuns.redeploying') : t('deployRuns.redeploy')}
                </InlineConfirmButton>
              </li>
            ))}
          </ul>
        </section>
      )}

      {notice && <div style={{ fontSize: 'var(--font-size-small)', color: 'var(--text-secondary)' }}>{notice}</div>}
      {error && <div role="alert" style={{ fontSize: 'var(--font-size-small)', color: 'var(--error-text)', whiteSpace: 'pre-wrap' }}>{error}</div>}
    </div>
  );
}
