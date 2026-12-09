import { useTranslations, useFormatter } from 'next-intl';
import type { RunLogLine } from '@/lib/runTarget/runTarget';
import { ALL_SERVICES, filterLogs, isRuntimeLine, logLineKeys, splitMatches, type LogFilter, type LogSourceFilter } from '@/lib/environments/logFilter';
import styles from './environments.module.css';

const SOURCES: readonly LogSourceFilter[] = ['all', 'output', 'runtime'];

/**
 * The merged output of every service, filterable by service, source (the service's own output vs the runtime's
 * notes about it) and text. Presentational: the filter lives in the container so a node in the topology can aim it.
 */
export function LogsTab({ lines, serviceIds, filter, onFilterChange }: {
  lines: readonly RunLogLine[];
  serviceIds: readonly string[];
  filter: LogFilter;
  onFilterChange: (next: LogFilter) => void;
}) {
  const t = useTranslations('environments');
  const format = useFormatter();
  const shown = filterLogs(lines, filter);
  const keys = logLineKeys(lines);

  return (
    <div className={styles.root} style={{ padding: 0 }}>
      <div className={styles.logTools}>
        <select
          aria-label={t('logs.service')}
          value={filter.service}
          onChange={(event) => onFilterChange({ ...filter, service: event.target.value })}
        >
          <option value={ALL_SERVICES}>{t('logs.allServices')}</option>
          {serviceIds.map((id) => <option key={id} value={id}>{id}</option>)}
        </select>
        <select
          aria-label={t('logs.source')}
          value={filter.source}
          onChange={(event) => onFilterChange({ ...filter, source: event.target.value as LogSourceFilter })}
        >
          {SOURCES.map((source) => <option key={source} value={source}>{t(`logs.source_${source}`)}</option>)}
        </select>
        <input
          type="search"
          aria-label={t('logs.search')}
          placeholder={t('logs.searchPlaceholder')}
          value={filter.query}
          onChange={(event) => onFilterChange({ ...filter, query: event.target.value })}
        />
      </div>
      {/* Announced politely and ONCE per change as a count: the list itself stays silent (a stream is too fast to read aloud). */}
      <p className={styles.srOnly} role="status" aria-live="polite">{t('logs.visibleCount', { count: shown.length })}</p>
      <div className={`${styles.logView} ${styles.mono}`} role="log" aria-live="off" aria-label={t('logs.label')}>
        {shown.length === 0 ? (
          <p className={styles.muted}>{lines.length === 0 ? t('logs.empty') : t('logs.noMatch')}</p>
        ) : shown.map((line) => (
          <div key={keys.get(line)} className={`${styles.logLine} ${isRuntimeLine(line) ? styles.logRuntime : ''}`}>
            <span className={styles.logTime}>{format.dateTime(line.at, { timeStyle: 'medium' })}</span>
            <span className={styles.logService} title={line.serviceId}>{line.serviceId}</span>
            <span className={styles.logText}>
              {splitMatches(line.text, filter.query).map((run, at) => (run.match ? <mark key={at} className={styles.mark}>{run.text}</mark> : run.text))}
            </span>
          </div>
        ))}
      </div>
      <p className={styles.muted}>{t('logs.hint')}</p>
    </div>
  );
}
