import { useTranslations } from 'next-intl';
import { adminApi, type AdminQueueConsole, type AdminQueueRow } from '@/lib/adminApi';
import { AdminError, AdminLoading, AdminPanelHeader, useAdminData, useAdminFormat } from '@/components/admin/adminShared';
import type { CollectionDescriptor } from '@/components/collection/descriptor';
import { LocalCollection } from '@/components/pm/LocalCollection';
import { StatTile } from '@/components/ui/StatTile';
import { useFormat } from '@/i18n/useFormat';

const URGENCIES = ['today', 'this-week', 'no-rush'] as const;

/**
 * Admin ▸ Growth ▸ Proof queue — the Wizard-of-Oz operator queue (UX-G008).
 * It replaced a public `/queue` page that listed requester emails; the superadmin
 * gate on the API is what keeps those contacts private. The rows render through the
 * ONE shared `<Collection>` (read-only, in memory), longest-waiting first.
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
  const waited = (row: AdminQueueRow) => (
    <span className="badge" title={fmtDateTime(row.createdAt)} style={{ whiteSpace: 'nowrap', color: row.overdue ? 'var(--error)' : 'var(--success)' }}>
      {t('minutes', { count: fmt.number(row.minutesWaiting) })}
    </span>
  );
  const workspace = (row: AdminQueueRow) => row.tenantName ?? String(row.tenantId);
  const ask = (row: AdminQueueRow) => <span style={{ whiteSpace: 'normal', wordBreak: 'break-word' }}>{row.ask || '—'}</span>;
  const replyTo = (row: AdminQueueRow) => <code style={{ wordBreak: 'break-all' }}>{row.email ?? '—'}</code>;
  const descriptor: CollectionDescriptor<AdminQueueRow> = {
    entity: null,
    surfaceKey: 'admin.growth.proofQueue',
    rowId: (row) => String(row.id),
    label: workspace,
    defaultView: 'table',
    defaultSort: { key: 'waiting', dir: 'desc' },
    emptyKey: 'empty',
    columns: [
      { key: 'waiting', header: t('colWaiting'), compare: (a, b) => a.minutesWaiting - b.minutesWaiting, cell: waited },
      { key: 'workspace', header: t('colWorkspace'), compare: (a, b) => workspace(a).localeCompare(workspace(b)), cell: workspace },
      { key: 'ask', header: t('colAsk'), cell: ask },
      { key: 'urgency', header: t('colUrgency'), cell: (row) => urgencyLabel(row.urgency) },
      { key: 'replyTo', header: t('colReplyTo'), cell: replyTo },
    ],
    card: (row) => (
      <div style={{ display: 'grid', gap: 6, minWidth: 0 }}>
        <div>{waited(row)} <span className="text-muted">{workspace(row)} · {urgencyLabel(row.urgency)}</span></div>
        {ask(row)}
        {replyTo(row)}
      </div>
    ),
  };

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
        <LocalCollection
          descriptor={descriptor}
          rows={rows}
          searchText={(row) => `${workspace(row)} ${row.ask} ${row.email ?? ''} ${row.urgency ?? ''}`}
        />
      )}
    </div>
  );
}
