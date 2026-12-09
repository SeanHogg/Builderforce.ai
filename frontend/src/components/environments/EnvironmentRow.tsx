import { useTranslations } from 'next-intl';
import type { RunSession } from '@/lib/runTarget/runTarget';
import type { EnvironmentSummary } from '@/lib/environments/environmentSummary';
import { SERVICE_TONE, anyActive, failedCount, stateCounts } from '@/lib/environments/serviceDisplay';
import { StateDot } from './StateDot';
import { useEnvironmentTitle } from './useEnvironmentTitle';
import { useEnvironmentView } from './useEnvironmentView';
import { useServiceControls } from './useServiceControls';
import styles from './environments.module.css';

/**
 * One environment of the list: its name, environment and tier, where it runs, a count per service state, and what
 * can be done to it without opening it — Open, Stop while it runs, Start once it has stopped. A run the console
 * cannot control (a container preview) can only be listed.
 */
export function EnvironmentRow({ environment, session, onOpen }: {
  environment: EnvironmentSummary;
  session: RunSession | undefined;
  onOpen: (key: string) => void;
}) {
  const t = useTranslations('environments');
  const titleOf = useEnvironmentTitle();
  const { view } = useEnvironmentView(session ?? null);
  const controls = useServiceControls(session ?? null, view);
  const states = environment.services.map((service) => service.state);
  const running = anyActive(states);
  const tone = failedCount(states) > 0 ? 'bad' : environment.services.some((service) => SERVICE_TONE[service.state] === 'ok') ? 'ok' : 'off';
  const busy = controls.busy.size > 0;
  const title = titleOf(environment);

  return (
    <li className={styles.row}>
      <StateDot tone={tone} />
      {/* A pointer shortcut only: the Open button beside it is the row's single tab stop. */}
      <button type="button" className={styles.rowTitle} tabIndex={-1} onClick={() => onOpen(environment.key)} disabled={!environment.managed} aria-label={title}>
        <b>{title}</b>
        {environment.environment && environment.name && <span className={styles.tag}>{environment.environment}</span>}
        {environment.tier && <span className={styles.tag}>{t(`tier.${environment.tier}`)}</span>}
      </button>
      <span className={styles.rowActions}>
        {environment.managed && (
          <>
            <button type="button" className={styles.btn} onClick={() => onOpen(environment.key)}>{t('action.open')}</button>
            {running ? (
              <button type="button" className={styles.btn} disabled={busy} onClick={() => void controls.environmentCommand('stopAll')}>{t('action.stop')}</button>
            ) : (
              <button type="button" className={styles.btn} disabled={busy} onClick={() => void controls.environmentCommand('startAll')}>{t('action.start')}</button>
            )}
          </>
        )}
      </span>
      <span className={styles.rowMeta}>
        <span>{t(`host.${environment.target}`)}</span>
        {stateCounts(environment.services.map((service) => service.state)).map(({ state, count }) => (
          <span key={state} className={styles.chip}>
            <StateDot tone={SERVICE_TONE[state]} />
            {t('stateCount', { count, state })}
          </span>
        ))}
        {!environment.managed && <span>{t('notManaged')}</span>}
      </span>
      {controls.error && <p className={`${styles.alert} ${styles.rowError}`} role="alert">{controls.error}</p>}
    </li>
  );
}
