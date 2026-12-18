import { useTranslations } from 'next-intl';
import { adminApi, type AdminQueueConsole } from '@/lib/adminApi';
import { AdminError, AdminLoading, AdminPanelHeader, useAdminData, useAdminFormat } from '@/components/admin/adminShared';
import { StatTile } from '@/components/ui/StatTile';
import { useFormat } from '@/i18n/useFormat';

const URGENCIES = ['today', 'this-week', 'no-rush'] as const;

/**
 * Admin ▸ Growth ▸ Proof queue — the Wizard-of-Oz operator queue (UX-G008).
 * It replaced a public `/queue` page that listed requester emails; the superadmin
 * gate on the API is what keeps those contacts private.
 */
export default function ProofQueuePanel() {
  const t = useTranslations('admin.proofQueue');
  const fmt = useFormat();
  const { fmtDateTime } = useAdminFormat();
  const { data, loading, error, reload } = useAdminData<AdminQueueConsole>(() => adminApi.proofQueue(), []);
  if (loading && !data) return <AdminLoading />;

  const rows = data?.rows ?? [];
  const urgencyLabel = (value: string | null) =>
    value && (URGENCIES as readonly string[]).includes(value) ? t(`urgency.${value as (typeof URGENCIES)[number]}`) : (value ?? '—');

  return (
    <div>
      <AdminError message={error} />
      <AdminPanelHeader title={t('title')} subtitle={t('subtitle')} onRefresh={reload} />
      {data && (
        <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap', marginBottom: 16 }}>
          <StatTile label={t('waiting')} value={fmt.number(data.waiting)} hint={t('waitingHint')} />
          <StatTile
            label={t('overdue')}
            value={fmt.number(data.overdue)}
            hint={t('overdueHint', { minutes: data.slaMinutes })}
            tone={data.overdue ? 'error' : undefined}
          />
          <StatTile label={t('oldest')} value={fmt.number(data.oldestMinutes)} hint={t('oldestHint')} />
        </div>
      )}
      {rows.length === 0 ? (error ? null : <p className="text-muted" style={{ padding: 24 }}>{t('empty')}</p>) : (
        <div className="table-wrap">
          <table className="data-table" style={{ fontSize: 'var(--font-size-small)' }}>
            <thead>
              <tr>
                <th>{t('colWaiting')}</th><th>{t('colWorkspace')}</th><th>{t('colAsk')}</th>
                <th>{t('colUrgency')}</th><th>{t('colReplyTo')}</th>
              </tr>
            </thead>
            <tbody>{rows.map((row) => (
              <tr key={row.id}>
                <td style={{ whiteSpace: 'nowrap' }} title={fmtDateTime(row.createdAt)}>
                  <span className="badge" style={{ color: row.overdue ? 'var(--error)' : 'var(--success)' }}>
                    {t('minutes', { count: fmt.number(row.minutesWaiting) })}
                  </span>
                </td>
                <td>{row.tenantName ?? row.tenantId}</td>
                <td style={{ maxWidth: 520, whiteSpace: 'normal', wordBreak: 'break-word' }}>{row.ask || '—'}</td>
                <td>{urgencyLabel(row.urgency)}</td>
                <td style={{ wordBreak: 'break-all' }}><code>{row.email ?? '—'}</code></td>
              </tr>
            ))}</tbody>
          </table>
        </div>
      )}
    </div>
  );
}
