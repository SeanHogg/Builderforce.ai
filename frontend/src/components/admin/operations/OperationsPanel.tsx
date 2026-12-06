/**
 * Operations — the SuperAdmin control for work that no longer runs on a clock.
 *
 * Nothing is scheduled: the platform wakes its database only for user traffic or an
 * operator action. This page is where the operator processes due work and runs the
 * maintenance, insight, billing, integration, comms and agent operations by hand.
 * The header indicators come from KV, so opening the page does not wake Neon.
 *
 * Runs are sequenced HERE (see `useOperationRunner`), one request per operation.
 */
import { useCallback, useMemo, useState } from 'react';
import { useTranslations } from 'next-intl';
import { useFormat } from '@/i18n/useFormat';
import { AdminError, AdminLoading, AdminPanelHeader, errText, useAdminData } from '../adminShared';
import MarginStrip from './MarginStrip';
import OperationGroupCard from './OperationGroupCard';
import { operationsApi, type OperationGroup, type OperationsOverview, type OperationView } from './operationsClient';
import { useOperationRunner } from './useOperationRunner';

export default function OperationsPanel() {
  const t = useTranslations('admin.operations');
  const fmt = useFormat();
  const { data, loading, error, reload, setError } = useAdminData<OperationsOverview>(() => operationsApi.overview());
  const { progress, running, runOne, runMany } = useOperationRunner({ onSettled: reload });
  const [toggling, setToggling] = useState(false);

  const busy = running || toggling;

  const dueOperations = useMemo(
    () => data?.groups.find((g) => g.group === 'due')?.operations ?? [],
    [data],
  );

  const toggle = useCallback(async (op: OperationView, enabled: boolean) => {
    try {
      setToggling(true);
      setError('');
      await operationsApi.setEnabled(op.key, enabled);
      reload();
    } catch (cause) {
      setError(errText(cause));
    } finally {
      setToggling(false);
    }
  }, [reload, setError]);

  const runGroup = useCallback(
    (group: OperationGroup, operations: readonly OperationView[]) => runMany(operations, t(`group.${group}`)),
    [runMany, t],
  );

  if (loading && !data) return <AdminLoading />;

  const indicators = data?.indicators;
  const dueCount = indicators?.dueCount ?? 0;

  return (
    <div>
      <AdminPanelHeader
        title={t('title')}
        subtitle={t('subtitle')}
        onRefresh={reload}
        actions={(
          <button
            type="button"
            className="btn-ghost"
            disabled={busy || dueOperations.length === 0}
            onClick={() => void runMany(dueOperations, t('group.due'))}
          >
            {running ? t('running') : t('runDueNow')}
          </button>
        )}
      />
      <AdminError message={error} />

      {indicators && (
        <div className="health-card" style={{ padding: 16, marginBottom: 16 }} data-testid="operations-indicators">
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))', gap: 12 }}>
            <div>
              <div className="text-muted ui-text-small">{t('indicators.workWaiting')}</div>
              <div style={{ fontWeight: 600 }}>
                {indicators.workWaitingSince ? t('indicators.since', { when: fmt.dateTime(indicators.workWaitingSince) }) : t('indicators.nothingWaiting')}
              </div>
            </div>
            <div>
              <div className="text-muted ui-text-small">{t('indicators.due')}</div>
              <div style={{ fontWeight: 600, color: dueCount > 0 ? 'var(--warning)' : undefined }}>
                {dueCount > 0 && indicators.dueSince
                  ? t('indicators.dueSince', { count: dueCount, time: fmt.time(indicators.dueSince) })
                  : t('indicators.nothingDue')}
              </div>
            </div>
            <div>
              <div className="text-muted ui-text-small">{t('indicators.nextDue')}</div>
              <div style={{ fontWeight: 600 }}>{indicators.nextDueAt ? fmt.dateTime(indicators.nextDueAt) : t('indicators.noneArmed')}</div>
            </div>
          </div>
          {indicators.stalled.length > 0 && (
            <div role="status" style={{ marginTop: 12, borderInlineStart: '3px solid var(--warning)', paddingInlineStart: 12 }}>
              <div className="health-label" style={{ color: 'var(--warning)' }}>
                {t('stalled.heading', { count: indicators.stalled.length })}
              </div>
              <p className="text-muted ui-text-small" style={{ margin: '4px 0 0' }}>{t('stalled.explain')}</p>
              <ul className="ui-text-body" style={{ margin: '4px 0 0', paddingInlineStart: 20 }}>
                {indicators.stalled.map((entry) => (
                  <li key={entry.source}>
                    <code className="ui-text-small">{entry.source}</code>{' '}
                    <span className="text-muted">{t('stalled.since', { when: fmt.dateTime(entry.since) })}</span>
                  </li>
                ))}
              </ul>
            </div>
          )}
        </div>
      )}

      <MarginStrip />

      {(data?.groups ?? []).map((entry) => (
        <OperationGroupCard
          key={entry.group}
          group={entry.group}
          operations={entry.operations}
          progress={progress}
          busy={busy}
          onRunGroup={runGroup}
          onRun={(op) => void runOne(op)}
          onToggle={(op, enabled) => void toggle(op, enabled)}
        />
      ))}
    </div>
  );
}
