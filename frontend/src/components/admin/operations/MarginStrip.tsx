/**
 * Margin strip: gross margin per plan for the month against the target, the tenants
 * under it, and each database's size against its cap. Reads only our own data (the
 * API caches it for 15 minutes). Cloudflare usage and Neon compute-hours need vendor
 * tokens, so the strip links to those dashboards instead of showing them.
 */
import { useTranslations } from 'next-intl';
import { useFormat } from '@/i18n/useFormat';
import { usePlanName } from '@/lib/usePlanName';
import { AdminError, AdminLoading, useAdminData } from '../adminShared';
import { operationsApi, type MarginOverview } from './operationsClient';
import { useOpenTenantDetailTab } from '../tenantDetail/useOpenTenantDetail';

const CLOUDFLARE_DASHBOARD_URL = 'https://dash.cloudflare.com';
const NEON_DASHBOARD_URL = 'https://console.neon.tech';

export default function MarginStrip() {
  const t = useTranslations('admin.operations.margin');
  const fmt = useFormat();
  const planName = usePlanName();
  const tDetail = useTranslations('admin.tenantDetail');
  const openTenant = useOpenTenantDetailTab();
  const { data, loading, error } = useAdminData<MarginOverview>(() => operationsApi.margin());

  if (loading && !data) return <AdminLoading />;
  if (error && !data) return <AdminError message={error} />;
  if (!data) return null;

  const pct = (value: number | null) => (value == null ? '—' : fmt.percent(value / 100, 0));
  const megabytes = (bytes: number) => fmt.number(bytes / 1_000_000, { style: 'unit', unit: 'megabyte', maximumFractionDigits: 0 });

  return (
    <section className="health-card" style={{ padding: 16, marginBottom: 16 }} aria-label={t('heading')}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline', flexWrap: 'wrap', gap: 8 }}>
        <div className="health-label">{t('heading')}</div>
        <span className="text-muted ui-text-small">
          {t('month', { month: data.month })} · {t('target', { pct: fmt.percent(data.targetPct / 100, 0) })}
        </span>
      </div>
      <AdminError message={error} />

      <div className="table-wrap" style={{ marginTop: 8 }}>
        <table className="data-table ui-text-small">
          <thead>
            <tr>
              <th>{t('plan')}</th>
              <th>{t('revenue')}</th>
              <th>{t('cost')}</th>
              <th>{t('marginPct')}</th>
            </tr>
          </thead>
          <tbody>
            {data.plans.map((line) => {
              const cost = line.aiCostCents + line.containerCostCents + line.storageCostCents + line.paymentFeeCents;
              const below = line.marginPct != null && line.marginPct < data.targetPct;
              return (
                <tr key={line.plan} data-testid={`margin-plan-${line.plan}`}>
                  <td>{planName(line.plan)}</td>
                  <td>{fmt.money(line.revenueCents / 100, 'USD')}</td>
                  <td>{fmt.money(cost / 100, 'USD')}</td>
                  <td style={{ color: below ? 'var(--warning)' : undefined, fontWeight: 600 }}>
                    {pct(line.marginPct)}
                    {below && <span className="badge badge-warning" style={{ marginInlineStart: 6 }}>{t('belowTarget')}</span>}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>

      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(240px, 1fr))', gap: 16, marginTop: 16 }}>
        <div>
          <div className="text-muted ui-text-small">{t('belowTargetHeading')}</div>
          {data.tenantsBelowTarget.length === 0 ? (
            <p className="ui-text-body" style={{ margin: '4px 0 0' }}>{t('noneBelow')}</p>
          ) : (
            <ul className="ui-text-body" style={{ margin: '4px 0 0', paddingInlineStart: 20 }} data-testid="tenants-below-target">
              {data.tenantsBelowTarget.map((tenant) => (
                <li key={tenant.tenantId}>
                  <button
                    type="button"
                    className="btn-ghost"
                    style={{ padding: 0, textAlign: 'start' }}
                    onClick={() => openTenant(Number(tenant.tenantId), 'costs')}
                    aria-label={tDetail('openCosts', { name: tenant.name })}
                  >
                    {tenant.name} <span className="text-muted">({planName(tenant.plan)})</span>{' '}
                    <span style={{ color: 'var(--warning)', fontWeight: 600 }}>{pct(tenant.marginPct)}</span>
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>
        <div>
          <div className="text-muted ui-text-small">{t('databasesHeading')}</div>
          <ul className="ui-text-body" style={{ margin: '4px 0 0', paddingInlineStart: 20 }}>
            {data.databases.map((db) => {
              const used = db.capBytes > 0 ? db.bytes / db.capBytes : 0;
              return (
                <li key={db.project} data-testid={`db-${db.project}`}>
                  {t(`project.${db.project}`)}{' '}
                  <span style={{ color: used >= 0.8 ? 'var(--warning)' : undefined, fontWeight: 600 }}>
                    {t('dbUsage', { used: megabytes(db.bytes), cap: megabytes(db.capBytes), pct: fmt.percent(used, 0) })}
                  </span>
                </li>
              );
            })}
          </ul>
        </div>
      </div>

      <p className="ui-text-small" style={{ margin: '12px 0 0', display: 'flex', flexWrap: 'wrap', gap: 12 }}>
        <a href={CLOUDFLARE_DASHBOARD_URL} target="_blank" rel="noopener noreferrer">{t('cloudflareLink')}</a>
        <a href={NEON_DASHBOARD_URL} target="_blank" rel="noopener noreferrer">{t('neonLink')}</a>
      </p>
    </section>
  );
}
