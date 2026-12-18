import { useTranslations } from 'next-intl';
import { adminApi, type AdminPilotConsole, type AdminPilotRow } from '@/lib/adminApi';
import { AdminError, AdminLoading, AdminPanelHeader, useAdminData, useAdminFormat } from '@/components/admin/adminShared';
import type { CollectionDescriptor } from '@/components/collection/descriptor';
import { LocalCollection } from '@/components/pm/LocalCollection';
import { StatTile } from '@/components/ui/StatTile';
import { useFormat } from '@/i18n/useFormat';

const USED = ['daily', 'weekly', 'no'] as const;
const GONE = ['very', 'somewhat', 'not'] as const;

/**
 * Admin ▸ Growth ▸ Pilot report — what each pilot cohort said (UX-G008).
 * It replaced a public `/pilot-report` feed that carried participants' contacts;
 * the superadmin gate on the API is what keeps them private. The rows render through
 * the ONE shared `<Collection>` (read-only, in memory), newest first.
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
  const workspace = (row: AdminPilotRow) => row.tenantName ?? String(row.tenantId);
  const who = (row: AdminPilotRow) => <span style={{ wordBreak: 'break-all' }}>{row.who ?? '—'}</span>;
  const friction = (row: AdminPilotRow) => <span style={{ whiteSpace: 'normal', wordBreak: 'break-word' }}>{row.friction || '—'}</span>;
  const descriptor: CollectionDescriptor<AdminPilotRow> = {
    entity: null,
    surfaceKey: 'admin.growth.pilotReport',
    rowId: (row) => String(row.id),
    label: workspace,
    defaultView: 'table',
    defaultSort: { key: 'when', dir: 'desc' },
    emptyKey: 'empty',
    columns: [
      { key: 'when', header: t('colWhen'), compare: (a, b) => a.createdAt.localeCompare(b.createdAt), cell: (row) => <span style={{ whiteSpace: 'nowrap' }}>{fmtDate(row.createdAt)}</span> },
      { key: 'workspace', header: t('colWorkspace'), compare: (a, b) => workspace(a).localeCompare(workspace(b)), cell: workspace },
      { key: 'who', header: t('colWho'), cell: who },
      { key: 'week', header: t('colWeek'), compare: (a, b) => (a.week ?? 0) - (b.week ?? 0), cell: (row) => row.week ?? '—' },
      { key: 'used', header: t('colUsed'), cell: (row) => usedLabel(row.used) },
      { key: 'ifGone', header: t('colIfGone'), cell: (row) => goneLabel(row.disappointed) },
      { key: 'friction', header: t('colFriction'), cell: friction },
    ],
    card: (row) => (
      <div style={{ display: 'grid', gap: 6, minWidth: 0 }}>
        <div className="text-muted">{fmtDate(row.createdAt)} · {workspace(row)}</div>
        {who(row)}
        <div>{usedLabel(row.used)} · {goneLabel(row.disappointed)}</div>
        {friction(row)}
      </div>
    ),
  };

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
        <LocalCollection
          descriptor={descriptor}
          rows={rows}
          searchText={(row) => `${workspace(row)} ${row.who ?? ''} ${row.friction}`}
        />
      )}
    </div>
  );
}
