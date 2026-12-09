import { useState } from 'react';
import { useTranslations } from 'next-intl';
import type { ServiceView } from '@seanhogg/builderforce-webcontainers-core/app/view';
import type { RunSession } from '@/lib/runTarget/runTarget';
import { useRunLogs } from '@/components/preview/useRunLogs';
import { fixPromptValues } from '@/lib/environments/brainHandoff';
import { canGoStale } from '@/lib/environments/freshness';
import { ALL_SERVICES, DEFAULT_LOG_FILTER, LOG_CAP, type LogFilter } from '@/lib/environments/logFilter';
import { SERVICE_TONE, anyActive, displayState, failedCount, isUp } from '@/lib/environments/serviceDisplay';
import { BuildsTab } from './BuildsTab';
import { Freshness } from './Freshness';
import { LogsTab } from './LogsTab';
import { ServicesTab } from './ServicesTab';
import { StateDot } from './StateDot';
import { TopologyTab } from './TopologyTab';
import { useCopyEnvironmentDiagnostics } from './useCopyEnvironmentDiagnostics';
import { useEnvironmentView } from './useEnvironmentView';
import { useServiceControls } from './useServiceControls';
import styles from './environments.module.css';

export type EnvironmentTab = 'services' | 'topology' | 'logs' | 'builds';

/**
 * One environment: header (state, freshness, whole-environment commands, Copy diagnostics) and the active tab.
 * The container for Services / Topology / Logs / Builds — it owns the hooks, the tabs only draw.
 */
export function EnvironmentDetail({ session, projectId, title, tab, onTabChange, onAskBrain }: {
  session: RunSession;
  projectId: string;
  title: string;
  tab: EnvironmentTab;
  onTabChange: (tab: EnvironmentTab) => void;
  /** Start a Brain turn (the canvas's one turn door). Absent where there is no Brain: then no "Fix with the Brain". */
  onAskBrain?: (prompt: string) => void;
}) {
  const t = useTranslations('environments');
  const { view, topology } = useEnvironmentView(session);
  const logs = useRunLogs(session, undefined, LOG_CAP);
  const controls = useServiceControls(session, view);
  const copier = useCopyEnvironmentDiagnostics(session, view, projectId, logs);
  const [filter, setFilter] = useState<LogFilter>(DEFAULT_LOG_FILTER);

  if (!view) return <p className={styles.muted}>{t('ended')}</p>;

  const states = view.services.map(displayState);
  const up = states.filter(isUp).length;
  const failed = failedCount(states);
  const active = anyActive(states);
  const environmentBusy = controls.busy.size > 0;
  const openLogs = (serviceId: string) => {
    setFilter({ ...DEFAULT_LOG_FILTER, service: serviceId });
    onTabChange('logs');
  };
  const fix = onAskBrain
    ? (service: ServiceView) => {
        const values = fixPromptValues(service, logs.lines, t('brain.noOutput'));
        if (values) onAskBrain(t('brain.fixPrompt', values));
      }
    : undefined;

  return (
    <div className={styles.root}>
      <div className={styles.head}>
        <h3 className={styles.headTitle}>{title}</h3>
        {view.environment && <span className={styles.tag}>{view.environment}</span>}
        {view.tier && <span className={styles.tag}>{t(`tier.${view.tier}`)}</span>}
        <span className={styles.chip}><StateDot tone={failed > 0 ? 'bad' : SERVICE_TONE[up > 0 ? 'running' : 'stopped']} />{t('summary.up', { count: up })}</span>
        {failed > 0 && <span className={styles.chip}>{t('summary.failed', { count: failed })}</span>}
        <Freshness updatedAt={view.freshness.updatedAt} canGoStale={canGoStale(session)} />
      </div>
      <div className={styles.actions}>
        {active ? (
          <>
            <button type="button" className={styles.btn} disabled={environmentBusy} onClick={() => void controls.environmentCommand('restartAll')}>{t('action.restartAll')}</button>
            <button type="button" className={styles.btn} disabled={environmentBusy} onClick={() => void controls.environmentCommand('stopAll')}>{t('action.stopAll')}</button>
          </>
        ) : (
          <button type="button" className={styles.btn} disabled={environmentBusy} onClick={() => void controls.environmentCommand('startAll')}>{t('action.startAll')}</button>
        )}
        <button type="button" className={styles.btn} onClick={() => void copier.copy()}>
          {copier.state === 'copied' ? t('action.copied') : copier.state === 'error' ? t('action.copyFailed') : t('action.copyDiagnostics')}
        </button>
      </div>
      {controls.error && <p className={styles.alert} role="alert">{controls.error}</p>}
      {tab === 'services' && (
        <ServicesTab view={view} busy={controls.busy} onCommand={(action, id) => void controls.serviceCommand(action, id)} onOpenLogs={openLogs} onFix={fix} />
      )}
      {tab === 'topology' && <TopologyTab view={view} layout={topology} selectedId={filter.service === ALL_SERVICES ? null : filter.service} onSelect={openLogs} />}
      {tab === 'logs' && <LogsTab lines={logs.lines} serviceIds={view.services.map((service) => service.id)} filter={filter} onFilterChange={setFilter} />}
      {tab === 'builds' && <BuildsTab projectId={projectId} />}
    </div>
  );
}
