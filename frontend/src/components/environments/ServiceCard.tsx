import { useTranslations } from 'next-intl';
import type { ServiceView } from '@seanhogg/builderforce-webcontainers-core/app/view';
import { SERVICE_TONE, actionLabelKey, displayState, serviceActions, type ServiceAction } from '@/lib/environments/serviceDisplay';
import type { StopKind } from '@/lib/runTarget/runTarget';
import { StateDot } from './StateDot';
import styles from './environments.module.css';

/**
 * One service: state, restarts, its actions, and WHY it is not running — the last failure, or the dependencies
 * a queued service waits for. Presentational: the container owns what a command does.
 */
export function ServiceCard({ service, busy, onCommand, onOpenLogs, onFix, stopKind }: {
  service: ServiceView;
  busy: boolean;
  onCommand: (action: ServiceAction, serviceId: string) => void;
  /** Absent where the session has no logs to open, and then so is the Logs action. */
  onOpenLogs?: (serviceId: string) => void;
  /** `detach`: this session's stop only lets go (the container keeps running) — labelled and hinted so. */
  stopKind?: StopKind;
  /** Hand the failed service to the Brain; absent where there is no Brain to ask, and then so is the button. */
  onFix?: (service: ServiceView) => void;
}) {
  const t = useTranslations('environments');
  const state = displayState(service);
  const error = service.lastError;
  const actions = serviceActions(service);
  const detaches = stopKind === 'detach';
  const stateWord = detaches && state === 'stopped' ? t('stateDetached') : t(`state.${state}`);
  const classes = [styles.card, state === 'failed' ? styles.cardFailed : ''].join(' ').trim();

  return (
    <div className={classes} data-service={service.id}>
      <StateDot tone={SERVICE_TONE[state]} />
      <div className={styles.cardName}>
        <b className={styles.mono}>{service.id}</b>
        <span className={styles.muted}>{stateWord}</span>
        {service.restarts > 0 && <span className={styles.muted}>{t('restarts', { count: service.restarts })}</span>}
      </div>
      <div className={styles.cardBody}>
        <div className={styles.facts}>
          <span>{service.runtime}</span>
          {service.port !== undefined && <span className={styles.mono}>{t('port', { port: service.port })}</span>}
          {service.url && <span className={styles.mono}>{service.url}</span>}
          {service.dependsOn.length > 0 && <span>{t('needs', { services: service.dependsOn.join(', ') })}</span>}
        </div>
        {state === 'queued' && service.waitingOn.length > 0 && (
          <p className={styles.wait}>{t('waitsFor', { services: service.waitingOn.join(', ') })}</p>
        )}
        {error && (
          <p className={styles.error} role={state === 'failed' ? 'alert' : undefined}>
            {t('failure', { phase: error.phase, message: error.message })}
            {error.willRestart ? ` ${t('willRestart')}` : ''}
          </p>
        )}
        {detaches && (actions.includes('stop') || actions.includes('start')) && <p className={styles.wait}>{t('detachHint')}</p>}
        <div className={styles.actions}>
          {actions.map((action) => (
            <button
              key={action}
              type="button"
              className={styles.btn}
              disabled={busy}
              onClick={() => onCommand(action, service.id)}
            >
              {t(`action.${actionLabelKey(action, stopKind)}`)}
            </button>
          ))}
          {onOpenLogs && <button type="button" className={styles.btn} onClick={() => onOpenLogs(service.id)}>{t('action.logs')}</button>}
          {state === 'failed' && error && onFix && (
            <button type="button" className={`${styles.btn} ${styles.btnFix}`} onClick={() => onFix(service)}>{t('action.fixWithBrain')}</button>
          )}
        </div>
      </div>
    </div>
  );
}
