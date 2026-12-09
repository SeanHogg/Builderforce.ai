import { useTranslations } from 'next-intl';
import type { RunSession } from '@/lib/runTarget/runTarget';
import { environmentTotals, type EnvironmentSummary } from '@/lib/environments/environmentSummary';
import { anyActive } from '@/lib/environments/serviceDisplay';
import { EnvironmentRow } from './EnvironmentRow';
import styles from './environments.module.css';

export type EnvironmentListTab = 'running' | 'stopped';

/** The totals across every environment, as the design's KPI strip: environments running, services up, services failed. */
function KpiStrip({ environments }: { environments: readonly EnvironmentSummary[] }) {
  const t = useTranslations('environments');
  const totals = environmentTotals(environments);
  const kpis: Array<{ id: string; label: string; value: number; bad?: boolean }> = [
    { id: 'running', label: t('kpi.running'), value: totals.running },
    { id: 'up', label: t('kpi.up'), value: totals.servicesUp },
    { id: 'failed', label: t('kpi.failed'), value: totals.servicesFailed, bad: totals.servicesFailed > 0 },
  ];
  return (
    <div className={styles.kpis} role="group" aria-label={t('kpi.label')}>
      {kpis.map((kpi) => (
        <div key={kpi.id} className={styles.kpi}>
          <div className={styles.kpiLabel}>{kpi.label}</div>
          <div className={`${styles.kpiValue} ${kpi.bad ? styles.kpiBad : ''}`.trim()}>{kpi.value}</div>
        </div>
      ))}
    </div>
  );
}

/**
 * Every live environment: the KPI strip, then the rows of the shown tab (Running or Stopped), each with its
 * name, environment, tier, where it runs, a count per service state and Open / Stop / Start. Presentational: the
 * tab and the way to a session belong to the container.
 */
export function EnvironmentList({ environments, tab, sessionOf, onSelect }: {
  environments: readonly EnvironmentSummary[];
  tab: EnvironmentListTab;
  sessionOf: (key: string) => RunSession | undefined;
  onSelect: (key: string) => void;
}) {
  const t = useTranslations('environments');

  if (environments.length === 0) {
    return (
      <div className={styles.root}>
        <p>{t('empty')}</p>
        <p className={styles.muted}>{t('emptyHint')}</p>
      </div>
    );
  }

  const shown = environments.filter((environment) => anyActive(environment.services.map((service) => service.state)) === (tab === 'running'));

  return (
    <div className={styles.root}>
      <KpiStrip environments={environments} />
      {shown.length === 0 ? (
        <p className={styles.muted}>{t(tab === 'running' ? 'noneRunning' : 'noneStopped')}</p>
      ) : (
        <ul className={styles.list} aria-label={t('listLabel')}>
          {shown.map((environment) => (
            <EnvironmentRow key={environment.key} environment={environment} session={sessionOf(environment.key)} onOpen={onSelect} />
          ))}
        </ul>
      )}
      <p className={styles.muted}>{t('listHint')}</p>
    </div>
  );
}
