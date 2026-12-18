import { useTranslations } from 'next-intl';
import { adminApi, type AdminPilotConsole } from '@/lib/adminApi';
import { AdminError, AdminLoading, AdminPanelHeader, useAdminData, useAdminFormat } from '@/components/admin/adminShared';
import { StatTile } from '@/components/ui/StatTile';
import { useFormat } from '@/i18n/useFormat';

const USED = ['daily', 'weekly', 'no'] as const;
const GONE = ['very', 'somewhat', 'not'] as const;

/**
 * Admin ▸ Growth ▸ Pilot report — what each pilot cohort said (UX-G008).
 * It replaced a public `/pilot-report` feed that carried participants' contacts;
 * the superadmin gate on the API is what keeps them private.
 */
export default function PilotReportPanel() {
  const t = useTranslations('admin.pilotReport');
  const fmt = useFormat();
  const { fmtDate } = useAdminFormat();
  const { data, loading, error, reload } = useAdminData<AdminPilotConsole>(() => adminApi.proofPilotReport(), []);
  if (loading && !data) return <AdminLoading />;

  const rows = data?.rows ?? [];
  const usedLabel = (value: string | null) =>
    value && (USED as readonly string[]).includes(value) ? t(`used.${value as (typeof USED)[number]}`) : (value ?? '—');
  const goneLabel = (value: string | null) =>
    value && (GONE as readonly string[]).includes(value) ? t(`gone.${value as (typeof GONE)[number]}`) : (value ?? '—');

  return (
    <div>
      <AdminError message={error} />
      <AdminPanelHeader title={t('title')} subtitle={t('subtitle')} onRefresh={reload} />
      {data && (
        <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap', marginBottom: 16 }}>
          <StatTile label={t('cohort')} value={fmt.number(data.cohortSize)} hint={t('cohortHint')} />
          <StatTile label={t('responses')} value={fmt.number(data.responses)} hint={t('responsesHint', { count: fmt.number(rows.length) })} />
          <StatTile
            label={t('veryDisappointed')}
            value={data.veryDisappointedPct == null ? '—' : `${fmt.number(data.veryDisappointedPct)}%`}
            hint={t('veryHint')}
          />
        </div>
      )}
      {rows.length === 0 ? (error ? null : <p className="text-muted" style={{ padding: 24 }}>{t('empty')}</p>) : (
        <div className="table-wrap">
          <table className="data-table" style={{ fontSize: 'var(--font-size-small)' }}>
            <thead>
              <tr>
                <th>{t('colWhen')}</th><th>{t('colWorkspace')}</th><th>{t('colWho')}</th><th>{t('colWeek')}</th>
                <th>{t('colUsed')}</th><th>{t('colIfGone')}</th><th>{t('colFriction')}</th>
              </tr>
            </thead>
            <tbody>{rows.map((row) => (
              <tr key={row.id}>
                <td style={{ whiteSpace: 'nowrap' }}>{fmtDate(row.createdAt)}</td>
                <td>{row.tenantName ?? row.tenantId}</td>
                <td style={{ wordBreak: 'break-all' }}>{row.who ?? '—'}</td>
                <td>{row.week ?? '—'}</td>
                <td>{usedLabel(row.used)}</td>
                <td>{goneLabel(row.disappointed)}</td>
                <td style={{ maxWidth: 520, whiteSpace: 'normal', wordBreak: 'break-word' }}>{row.friction || '—'}</td>
              </tr>
            ))}</tbody>
          </table>
        </div>
      )}
    </div>
  );
}
