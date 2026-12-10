/**
 * Session settings → "Run on a schedule" (Agent World phase F, paid).
 *
 * Render only: the schedule (interval or cron, timezone, hour window, on/off) is read and
 * written through `creationSessionScheduleApi` (`get` / `set`); validation, the plan gate
 * and the next-fire calculation are the API's (`api/src/application/schedule/`). A plan
 * without scheduled runs (Free) sees the upgrade path instead of the form — a Free session
 * still runs while it is open, and with "Run now".
 *
 * The intervals are the canvas card's own list (`CANVAS_SCHEDULE_INTERVALS`), so the
 * session-level form and the object-level "Run on its own" offer the same choices.
 */
import { useEffect, useState } from 'react';
import { useFormatter, useTranslations } from 'next-intl';
import { Select } from '@/components/Select';
import { Button, ButtonLink, TextField } from '@/components/ui';
import { faultText } from '@/lib/apiClient';
import {
  creationSessionScheduleApi,
  type CreationSessionSchedule,
  type CreationSessionScheduleView,
} from '@/lib/creationSessionScheduleApi';
import { CANVAS_SCHEDULE_INTERVALS } from '@/lib/canvasNodeAffordances';
import { upgradeHref } from '@/lib/upgradeHref';
import styles from './SessionEditorPanel.module.css';

type Mode = 'interval' | 'cron';

const browserZone = (): string => {
  try {
    return Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC';
  } catch {
    return 'UTC';
  }
};

const draftFrom = (view: CreationSessionScheduleView | null): CreationSessionSchedule =>
  view?.schedule ?? { enabled: false, everyMinutes: 60, timezone: browserZone() };

export function SessionScheduleSettings({ sessionId }: { sessionId: string }) {
  const t = useTranslations('sessionSchedule');
  const planT = useTranslations('common.plan');
  const format = useFormatter();
  const [view, setView] = useState<CreationSessionScheduleView | null>(null);
  const [draft, setDraft] = useState<CreationSessionSchedule>(() => draftFrom(null));
  const [mode, setMode] = useState<Mode>('interval');
  // The session whose schedule has been read — loading is derived from it, so a new
  // session shows the loading state on its first render rather than after an effect.
  const [loadedFor, setLoadedFor] = useState<string | null>(null);
  const loading = loadedFor !== sessionId;
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [saved, setSaved] = useState(false);

  useEffect(() => {
    let live = true;
    creationSessionScheduleApi.get(sessionId)
      .then((next) => {
        if (!live) return;
        setView(next);
        setDraft(draftFrom(next));
        setMode(next.schedule?.cron ? 'cron' : 'interval');
      })
      .catch((reason) => { if (live) setError(faultText(reason, t('loadFailed'))); })
      .finally(() => { if (live) setLoadedFor(sessionId); });
    return () => { live = false; };
  }, [sessionId, t]);

  if (loading) return <p className={styles.description}>{t('loading')}</p>;

  if (view && !view.entitled) {
    return (
      <div className={styles.field} role="region" aria-label={t('upgradeTitle')}>
        <strong>{t('upgradeTitle')}</strong>
        <p className={styles.description}>{t('upgradeBody')}</p>
        <ButtonLink href={upgradeHref('pro')} variant="primary">{t('upgradeCta', { plan: planT('pro') })}</ButtonLink>
      </div>
    );
  }

  const patch = (next: Partial<CreationSessionSchedule>) => { setSaved(false); setDraft((current) => ({ ...current, ...next })); };

  const save = async () => {
    setBusy(true);
    setError('');
    setSaved(false);
    const { cron, fromHour, toHour, weekdaysOnly, ...rest } = draft;
    const body: CreationSessionSchedule = mode === 'cron'
      ? { ...rest, ...(cron?.trim() ? { cron: cron.trim() } : {}) }
      : { ...rest, ...(fromHour ? { fromHour } : {}), ...(toHour ? { toHour } : {}), ...(weekdaysOnly ? { weekdaysOnly } : {}) };
    try {
      const next = await creationSessionScheduleApi.set(sessionId, body);
      setView(next);
      setDraft(draftFrom(next));
      setSaved(true);
    } catch (reason) {
      setError(faultText(reason, t('saveFailed')));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className={styles.form}>
      <div className={styles.field}>
        <label className={styles.fieldLabel} htmlFor="session-schedule-enabled">{t('enabled')}</label>
        <Button
          id="session-schedule-enabled"
          type="button"
          variant="secondary"
          aria-pressed={draft.enabled}
          onClick={() => patch({ enabled: !draft.enabled })}
        >{draft.enabled ? t('on') : t('off')}</Button>
      </div>

      <div className={styles.field}>
        <label className={styles.fieldLabel} htmlFor="session-schedule-mode">{t('mode')}</label>
        <Select id="session-schedule-mode" aria-label={t('mode')} value={mode} onChange={(event) => { setSaved(false); setMode(event.target.value as Mode); }}>
          <option value="interval">{t('modeInterval')}</option>
          <option value="cron">{t('modeCron')}</option>
        </Select>
      </div>

      {mode === 'interval' ? <>
        <div className={styles.field}>
          <label className={styles.fieldLabel} htmlFor="session-schedule-every">{t('every')}</label>
          <Select
            id="session-schedule-every"
            aria-label={t('every')}
            value={draft.everyMinutes}
            onChange={(event) => patch({ everyMinutes: Number(event.target.value) as CreationSessionSchedule['everyMinutes'] })}
          >{CANVAS_SCHEDULE_INTERVALS.map((minutes) => <option key={minutes} value={minutes}>{t('everyMinutes', { minutes })}</option>)}</Select>
        </div>
        <TextField id="session-schedule-from" type="time" label={t('fromHour')} value={draft.fromHour ?? ''} onChange={(event) => patch({ fromHour: event.target.value || undefined })} />
        <TextField id="session-schedule-to" type="time" label={t('toHour')} hint={t('windowHint')} value={draft.toHour ?? ''} onChange={(event) => patch({ toHour: event.target.value || undefined })} />
        <label className={styles.description}>
          <input type="checkbox" checked={draft.weekdaysOnly === true} onChange={(event) => patch({ weekdaysOnly: event.target.checked })} />{' '}
          {t('weekdaysOnly')}
        </label>
      </> : (
        <TextField id="session-schedule-cron" label={t('cron')} hint={t('cronHint')} value={draft.cron ?? ''} onChange={(event) => patch({ cron: event.target.value })} />
      )}

      <TextField id="session-schedule-timezone" label={t('timezone')} hint={t('timezoneHint')} value={draft.timezone} onChange={(event) => patch({ timezone: event.target.value })} />

      <p className={styles.description}>{t('floorHint')}</p>
      {view?.nextRunAt && <p className={styles.description}>{t('nextRun', { when: format.dateTime(new Date(view.nextRunAt), { dateStyle: 'medium', timeStyle: 'short' }) })}</p>}
      {view?.lastRun && <p className={styles.description}>{t('lastRun', { status: t(`status.${view.lastRun.status}`), when: format.dateTime(new Date(view.lastRun.finishedAt), { dateStyle: 'medium', timeStyle: 'short' }) })}</p>}
      {error && <p className={styles.error} role="alert">{error}</p>}
      {saved && <p className={styles.description} role="status">{t('saved')}</p>}
      <div>
        <Button type="button" variant="primary" loading={busy} onClick={() => void save()}>{t('save')}</Button>
      </div>
    </div>
  );
}
