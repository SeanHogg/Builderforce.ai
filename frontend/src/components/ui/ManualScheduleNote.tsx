import { useTranslations } from 'next-intl';

/**
 * The ONE note every schedule editor carries now that nothing runs on a clock:
 * scheduled work waits until an operator processes the due items. Monitors,
 * reports, campaigns, workflow schedules, reminders, collections and job alerts
 * all show this exact sentence, so the promise cannot drift between editors.
 *
 * Presentational and tiny on purpose: a string from `common.schedule.manualProcessing`.
 */
export function ManualScheduleNote({ className }: { className?: string }) {
  const t = useTranslations('common.schedule');
  return (
    <p
      className={className}
      data-testid="manual-schedule-note"
      style={className ? undefined : { margin: '4px 0 0', fontSize: 'var(--font-size-small)', color: 'var(--text-muted)' }}
    >
      {t('manualProcessing')}
    </p>
  );
}
