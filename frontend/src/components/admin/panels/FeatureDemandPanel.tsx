import { useTranslations } from 'next-intl';
import { adminApi, type AdminFeatureDemand, type AdminFeatureDemandRow } from '@/lib/adminApi';
import { AdminError, AdminLoading, AdminPanelHeader, useAdminData, useAdminFormat } from '@/components/admin/adminShared';
import type { CollectionDescriptor } from '@/components/collection/descriptor';
import { LocalCollection } from '@/components/pm/LocalCollection';
import { StatTile } from '@/components/ui/StatTile';
import { useFormat } from '@/i18n/useFormat';

/** Feature key → its catalog label. A key the console does not know yet shows as itself. */
const FEATURE_LABEL_KEYS: Record<string, 'feature.customDomain'> = {
  'platform:custom-domain': 'feature.customDomain',
};

/**
 * Admin ▸ Growth ▸ Feature demand — who asked for a platform feature that is not built yet.
 * Custom domains first (HOST-G016): "Use your own domain" answers "coming soon" and records the
 * ask once per person; this is the number that decides when the own-account proxy gets built.
 * The asks render through the ONE shared `<Collection>` (read-only, in memory), newest first.
 */
export default function FeatureDemandPanel() {
  const t = useTranslations('admin.featureDemand');
  const fmt = useFormat();
  const { fmtDateTime } = useAdminFormat();
  const { data, loading, error, reload } = useAdminData<AdminFeatureDemand>(() => adminApi.featureDemand(), []);
  if (loading && !data) return <AdminLoading />;

  const rows = data?.rows ?? [];
  const featureLabel = (feature: string) => {
    const key = FEATURE_LABEL_KEYS[feature];
    return key ? t(key) : feature;
  };
  const workspace = (row: AdminFeatureDemandRow) => row.tenantName ?? (row.tenantId != null ? String(row.tenantId) : '—');
  const email = (row: AdminFeatureDemandRow) => <code style={{ wordBreak: 'break-all' }}>{row.email}</code>;
  const asked = (row: AdminFeatureDemandRow) => <span style={{ whiteSpace: 'nowrap' }}>{fmtDateTime(row.createdAt)}</span>;
  const descriptor: CollectionDescriptor<AdminFeatureDemandRow> = {
    entity: null,
    surfaceKey: 'admin.growth.featureDemand',
    rowId: (row) => String(row.id),
    label: (row) => row.email,
    defaultView: 'table',
    defaultSort: { key: 'asked', dir: 'desc' },
    emptyKey: 'empty',
    columns: [
      { key: 'asked', header: t('colAsked'), compare: (a, b) => a.createdAt.localeCompare(b.createdAt), cell: asked },
      { key: 'feature', header: t('colFeature'), cell: (row) => featureLabel(row.feature) },
      { key: 'workspace', header: t('colWorkspace'), compare: (a, b) => workspace(a).localeCompare(workspace(b)), cell: workspace },
      { key: 'email', header: t('colEmail'), cell: email },
      { key: 'source', header: t('colSource'), cell: (row) => row.source ?? '—' },
    ],
    card: (row) => (
      <div style={{ display: 'grid', gap: 6, minWidth: 0 }}>
        <div>{asked(row)} <span className="text-muted">{featureLabel(row.feature)} · {workspace(row)}</span></div>
        {email(row)}
      </div>
    ),
  };

  return (
    <div>
      <AdminError message={error} />
      <AdminPanelHeader title={t('title')} subtitle={t('subtitle')} onRefresh={reload} />
      {data && data.features.map((total) => (
        <section key={total.feature} aria-label={featureLabel(total.feature)} style={{ marginBottom: 16 }}>
          <h3 style={{ margin: '0 0 8px', fontSize: 14 }}>{featureLabel(total.feature)}</h3>
          <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap' }}>
            <StatTile label={t('people')} value={fmt.number(total.people)} hint={t('peopleHint')} />
            <StatTile label={t('workspaces')} value={fmt.number(total.workspaces)} hint={t('workspacesHint')} />
            <StatTile
              label={t('lastAsked')}
              value={total.lastAt ? fmtDateTime(total.lastAt) : t('never')}
              hint={total.firstAt ? t('firstAsked', { date: fmtDateTime(total.firstAt) }) : undefined}
            />
          </div>
        </section>
      ))}
      {rows.length === 0 ? (error ? null : <p className="text-muted" style={{ padding: 24 }}>{t('empty')}</p>) : (
        <LocalCollection
          descriptor={descriptor}
          rows={rows}
          searchText={(row) => `${row.email} ${workspace(row)} ${row.feature} ${row.source ?? ''}`}
        />
      )}
    </div>
  );
}
