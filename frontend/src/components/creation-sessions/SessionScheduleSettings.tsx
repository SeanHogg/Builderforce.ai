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
import { ApiRequestError, faultText } from '@/lib/apiClient';
import {
  creationSessionScheduleApi,
  type CreationSessionSchedule,
  type CreationSessionScheduleView,
} from '@/lib/creationSessionScheduleApi';
import { CANVAS_SCHEDULE_INTERVALS } from '@/lib/canvasNodeAffordances';
import { grantsOutsideApproval } from '@builderforce/agent-workforce/grant-approval';
import type { RequestedGrants } from '@builderforce/agent-workforce';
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

/** Whether the stored approval still covers what the manifest declares NOW (the same test the run applies). */
const approvalCurrent = (view: CreationSessionScheduleView | null, declared: RequestedGrants | null): boolean =>
  !!view?.grantApproval && !!declared && grantsOutsideApproval(view.grantApproval.grants, declared).length === 0;

export function SessionScheduleSettings({ sessionId }: { sessionId: string }) {
  const t = useTranslations('sessionSchedule');
  // Whether the owner approves the declared grants for scheduled runs; starts from what is stored.
  const [approve, setApprove] = useState<boolean | null>(null);
  const planT = useTranslations('common.plan');
  const format = useFormatter();
  const [view, setView] = useState<CreationSessionScheduleView | null>(null);
  // What the app declares NOW comes from the API with the schedule (read from its manifest there), never from the page.
  const declared = view?.declaredGrants?.grants ?? null;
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
    // Approve what was SHOWN (the declared set and its fingerprint); unticking a stored approval revokes it; otherwise keep.
    const wantsApproval = approve ?? approvalCurrent(view, declared);
    // An approval that already IS the declared set is kept as stored (undefined), so a save never re-stamps who approved it and when.
    const storedIsDeclared = !!view?.grantApproval && view.grantApproval.fingerprint === view.declaredGrants?.fingerprint;
    const submission = wantsApproval && view?.declaredGrants
      ? (storedIsDeclared ? undefined : { fingerprint: view.declaredGrants.fingerprint })
      // Unticking revokes only when the declared grants are known: with them unknown the checkbox is not shown, so keep what is stored.
      : view?.declaredGrants && !wantsApproval && view.grantApproval ? null : undefined;
    try {
      // Saving carries the stamp of the object schedules listed below: the owner approves exactly those, never a card added since.
      const next = await creationSessionScheduleApi.set(sessionId, body, submission, view?.objectsFingerprint);
      setApprove(null);
      setView(next);
      setDraft(draftFrom(next));
      setSaved(true);
    } catch (reason) {
      // The server's 409 codes are worded here, in the person's language — never the server's English.
      const code = reason instanceof ApiRequestError ? reason.code : undefined;
      setError(
        code === 'grants_changed' ? t('grantsChanged')
          : code === 'grants_unknown' ? t('grantsUnreadable')
            : code === 'objects_changed' ? t('objectsChanged')
              : faultText(reason, t('saveFailed')),
      );
      // A stale fingerprint (the manifest, or the listed object schedules, changed since this was shown) re-reads the view so the
      // owner reviews the new list; the draft and the other inputs stay. A changed grant set also clears the grant tick.
      // Any other failure keeps the tick and the real error: a network blip must not silently drop the approval.
      if (code === 'grants_changed' || code === 'objects_changed') {
        creationSessionScheduleApi.get(sessionId)
          .then((next) => { setView(next); if (code === 'grants_changed') setApprove(null); })
          .catch((again) => setError(faultText(again, t('loadFailed'))));
      }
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

      <section className={styles.field} aria-label={t('grantsTitle')}>
        <strong>{t('grantsTitle')}</strong>
        <p className={styles.description}>{t('grantsIntro')}</p>
        {declared ? (
          <>
            <ul className={`${styles.description} ${styles.scheduleList}`}>
              <li>{t('grantsAutonomy', { mode: t(`autonomy.${declared.autonomy}`) })}</li>
              {declared.agents.map((agent) => <li key={agent.id}>{t('grantsAgent', { id: agent.id, role: agent.role, tools: agent.tools.length })}</li>)}
              {declared.externalActions.map((action) => <li key={action.tool}>{t('grantsExternal', { tool: action.tool, effect: t(`effect.${action.effect}`) })}</li>)}
              {declared.ceiling.usdPerDay !== undefined && <li>{t('grantsCeiling', { usd: declared.ceiling.usdPerDay })}</li>}
            </ul>
            <label className={styles.description}>
              <input
                type="checkbox"
                checked={approve ?? approvalCurrent(view, declared)}
                onChange={(event) => { setSaved(false); setApprove(event.target.checked); }}
              />{' '}
              {t('approveLabel')}
            </label>
          </>
        ) : <p className={styles.description}>{t('grantsUnknown')}</p>}
        <p className={styles.description} role="status">
          {!view?.grantApproval
            ? t('approvalNone')
            : approvalCurrent(view, declared) || !declared
              ? t('approvalCurrent', { when: format.dateTime(new Date(view.grantApproval.approvedAt), { dateStyle: 'medium', timeStyle: 'short' }) })
              : t('approvalStale')}
        </p>
      </section>

      <section className={styles.field} aria-label={t('objectsTitle')}>
        <strong>{t('objectsTitle')}</strong>
        {view && view.objectSchedules.length > 0 ? (
          <ul className={`${styles.description} ${styles.scheduleList}`}>
            {view.objectSchedules.map((entry) => (
              <li key={entry.objectId}>
                {entry.nextRunAt
                  ? t('objectNext', { title: entry.title, every: t('everyMinutes', { minutes: entry.schedule.everyMinutes }), when: format.dateTime(new Date(entry.nextRunAt), { dateStyle: 'medium', timeStyle: 'short' }) })
                  : t('objectRow', { title: entry.title, every: t('everyMinutes', { minutes: entry.schedule.everyMinutes }) })}
                {entry.approved === false && <strong>{' '}{t('objectPending')}</strong>}
              </li>
            ))}
          </ul>
        ) : <p className={styles.description}>{t('objectsNone')}</p>}
        {view?.objectSchedulesInert && <p className={styles.description} role="status">{t(`objectsInert.${view.objectSchedulesInert}`)}</p>}
        <p className={styles.description}>{t('objectsHint')}</p>
      </section>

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
