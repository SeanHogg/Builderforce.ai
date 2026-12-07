import { Icon } from '@/components/ui/Icon';
import React, { useState } from 'react';
import { useTranslations } from 'next-intl';
import { adminApi, type AdminTenant, type AdminUser, type TenantMember } from '@/lib/adminApi';
import { ViewToggle, type ViewMode } from '@/components/ViewToggle';
import { useEmulationLauncher } from '@/components/admin/EmulationLauncher';
import { AdminError, AdminLoading, errText } from '@/components/admin/adminShared';
import { useAdminFormat } from '@/components/admin/adminShared';
import { TenantTokenLimitOverrideEditor } from '@/components/admin/TenantTokenLimitOverrideEditor';
import { TenantPremiumOverrideEditor } from '@/components/admin/TenantPremiumOverrideEditor';
import { AdminDirectoryControls, useAdminDirectory } from '@/components/admin/AdminDirectoryControls';
import { PlanStateBadges, TenantDetailsButton, WalletBalances } from '@/components/admin/AdminTenantBadges';

/**
 * The minimal AdminUser the emulation launcher needs, built from a roster row.
 * Both the table and the card roster start emulation this way, so the shape —
 * including which fields a membership row can and cannot vouch for — is decided
 * once here rather than re-guessed per call site.
 */
function adminUserFromMember(m: TenantMember): AdminUser {
  return {
    id: m.id,
    email: m.email,
    username: m.username,
    displayName: m.displayName,
    isSuperadmin: false,
    createdAt: m.joinedAt,
    // A tenant member is by definition a builder in at least this workspace.
    accountType: 'standard',
    tenantCount: 1,
  };
}

const memberCell: React.CSSProperties = { padding: '4px 8px' };
const memberHead: React.CSSProperties = { textAlign: 'left', padding: '4px 8px', color: 'var(--text-muted)', fontWeight: 600 };

/** Billing status, cycle and seats in one muted line. */
function BillingSummary({ tenant }: { tenant: AdminTenant }) {
  const t = useTranslations('admin');
  return (
    <span className="text-muted" style={{ fontSize: 13 }}>
      {[tenant.billingStatus, tenant.billingCycle, tenant.seatCount != null ? t('tenants.seats', { count: tenant.seatCount }) : null,
        tenant.managedAgentHost !== 'none' ? t('tenants.managedHost', { status: tenant.managedAgentHost }) : null]
        .filter(Boolean).join(' · ')}
    </span>
  );
}

/** The expanded workspace: the two cap editors and the member roster (shared by table and card view). */
function TenantExpansion({ tenant, members, onPatch }: {
  tenant: AdminTenant;
  members: TenantMember[] | undefined;
  onPatch: (patch: Partial<AdminTenant>) => void;
}) {
  const t = useTranslations('admin');
  const { fmtDate } = useAdminFormat();
  const { startEmulation } = useEmulationLauncher();
  return (
    <div onClick={(e) => e.stopPropagation()}>
      <TenantTokenLimitOverrideEditor tenantId={tenant.id} value={tenant.tenantUsageOverride ?? null} onChange={(next) => onPatch({ tenantUsageOverride: next })} />
      <TenantPremiumOverrideEditor tenantId={tenant.id} value={tenant.premiumOverride === true} onChange={(next) => onPatch({ premiumOverride: next })} />
      {!members ? (
        <span style={{ fontSize: 12, color: 'var(--text-muted)' }}>{t('tenants.loadingMembers')}</span>
      ) : members.length === 0 ? (
        <span style={{ fontSize: 12, color: 'var(--text-muted)' }}>{t('tenants.noMembers')}</span>
      ) : (
        <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 12 }}>
          <thead>
            <tr>
              <th style={memberHead}>{t('tenants.memberEmail')}</th>
              <th style={memberHead}>{t('tenants.memberRole')}</th>
              <th style={memberHead}>{t('tenants.memberJoined')}</th>
              <th style={memberCell}></th>
            </tr>
          </thead>
          <tbody>
            {members.map((m) => (
              <tr key={m.id}>
                <td style={memberCell}>{m.email}</td>
                <td style={memberCell}><span className="badge badge-neutral" style={{ fontSize: 10 }}>{m.role}</span></td>
                <td style={{ ...memberCell, color: 'var(--text-muted)' }}>{fmtDate(m.joinedAt)}</td>
                <td style={memberCell}>
                  <button type="button" className="btn-ghost" style={{ fontSize: 11, padding: '2px 8px' }} onClick={() => startEmulation(adminUserFromMember(m))}>
                    {t('tenants.emulate')}
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </div>
  );
}

function Chevron({ open }: { open: boolean }) {
  return <span style={{ display: 'inline-block', marginRight: 6, transition: 'transform 0.2s', transform: open ? 'rotate(90deg)' : 'none' }}><Icon source="▶" size="1em" /></span>;
}

export default function TenantsPanel() {
  const { fmtDate } = useAdminFormat();
  const t = useTranslations('admin');

  const directory = useAdminDirectory(adminApi.tenantsPage);
  const { rows: tenants, loading, error, reload, setData, setError } = directory;
  // Optimistic patch of the loaded page (the per-tenant cap editors call this).
  const patchTenant = (id: number, patch: Partial<AdminTenant>) =>
    setData((prev) => prev && { ...prev, rows: prev.rows.map((x) => (x.id === id ? { ...x, ...patch } : x)) });

  const [tenantsViewMode, setTenantsViewMode] = useState<ViewMode>('table');
  const [expandedTenantId, setExpandedTenantId] = useState<number | null>(null);
  const [tenantMembersMap, setTenantMembersMap] = useState<Record<number, TenantMember[]>>({});

  const toggleExpand = async (tenantId: number) => {
    if (expandedTenantId === tenantId) {
      setExpandedTenantId(null);
      return;
    }
    setExpandedTenantId(tenantId);
    if (tenantMembersMap[tenantId]) return;
    try {
      const members = await adminApi.tenantMembers(tenantId);
      setTenantMembersMap((prev) => ({ ...prev, [tenantId]: members }));
    } catch (e) {
      setError(errText(e));
    }
  };
  const expandKeys = (tenantId: number) => (e: React.KeyboardEvent) => {
    if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); void toggleExpand(tenantId); }
  };
  const expansion = (tenant: AdminTenant) => (
    <TenantExpansion tenant={tenant} members={tenantMembersMap[tenant.id]} onPatch={(patch) => patchTenant(tenant.id, patch)} />
  );

  if (loading && tenants.length === 0 && !directory.q) return <AdminLoading />;

  return (
    <div>
      <AdminError message={error} />
      <div style={{ marginBottom: 12, display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 12 }}>
        <span className="text-muted" style={{ fontSize: 14 }}>{t('tenants.workspaceCount', { count: directory.total })}</span>
        <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
          <ViewToggle value={tenantsViewMode} onChange={setTenantsViewMode} />
          <button type="button" className="btn-ghost" onClick={reload}>
            ↻ {t('common.refresh')}
          </button>
        </div>
      </div>
      <AdminDirectoryControls placeholder={t('tenants.searchPlaceholder')} q={directory.q} offset={directory.offset} total={directory.total} onSearch={directory.search} onOffset={directory.setOffset} />
      {tenants.length === 0 ? (
        <p className="text-muted" style={{ padding: 24 }}>{t('tenants.empty')}</p>
      ) : tenantsViewMode === 'table' ? (
      <div className="table-wrap">
        <table className="data-table">
          <thead>
            <tr>
              <th style={{ width: 24 }}></th>
              <th>{t('tenants.colName')}</th>
              <th>{t('tenants.colSlug')}</th>
              <th>{t('tenants.colStatus')}</th>
              <th>{t('tenants.colPlan')}</th>
              <th>{t('tenants.colBilling')}</th>
              <th>{t('tenants.colWallets')}</th>
              <th>{t('tenants.colMembers')}</th>
              <th>{t('tenants.colAgentHosts')}</th>
              <th>{t('tenants.colCreated')}</th>
              <th></th>
            </tr>
          </thead>
          <tbody>
            {tenants.map((tenant) => (
              <React.Fragment key={tenant.id}>
                <tr role="button" tabIndex={0} style={{ cursor: 'pointer' }} onClick={() => { void toggleExpand(tenant.id); }} onKeyDown={expandKeys(tenant.id)}>
                  <td style={{ verticalAlign: 'middle' }}><Chevron open={expandedTenantId === tenant.id} /></td>
                  <td>{tenant.name}</td>
                  <td style={{ fontFamily: 'var(--font-mono)', fontSize: 13 }}>{tenant.slug}</td>
                  <td>
                    <span className={`badge ${tenant.status === 'active' ? 'badge-success' : 'badge-neutral'}`}>
                      {tenant.status}
                    </span>
                  </td>
                  <td><PlanStateBadges state={tenant} /></td>
                  <td><BillingSummary tenant={tenant} /></td>
                  <td><WalletBalances tenant={tenant} /></td>
                  <td>{tenant.memberCount}</td>
                  <td>{tenant.agentHostCount}</td>
                  <td className="text-muted">{fmtDate(tenant.createdAt)}</td>
                  <td><TenantDetailsButton tenantId={tenant.id} /></td>
                </tr>
                {expandedTenantId === tenant.id && (
                  <tr>
                    <td colSpan={11} style={{ padding: 0, background: 'var(--bg-elevated)' }}>
                      <div style={{ padding: '8px 16px 12px 40px' }}>{expansion(tenant)}</div>
                    </td>
                  </tr>
                )}
              </React.Fragment>
            ))}
          </tbody>
        </table>
      </div>
      ) : (
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(280px, 1fr))', gap: 16 }}>
          {tenants.map((tenant) => {
            const expanded = expandedTenantId === tenant.id;
            return (
              <div
                key={tenant.id}
                style={{
                  background: 'var(--bg-elevated)',
                  border: '1px solid var(--border-subtle)',
                  borderRadius: 'var(--radius-lg)',
                  padding: 18,
                  display: 'flex',
                  flexDirection: 'column',
                  gap: 10,
                }}
              >
                <div role="button" tabIndex={0} style={{ cursor: 'pointer', display: 'flex', flexDirection: 'column', gap: 10 }} onClick={() => { void toggleExpand(tenant.id); }} onKeyDown={expandKeys(tenant.id)}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: 8 }}>
                    <span style={{ fontWeight: 600 }}><Chevron open={expanded} />{tenant.name}</span>
                    <PlanStateBadges state={tenant} />
                  </div>
                  <div style={{ fontFamily: 'var(--font-mono)', fontSize: 13, color: 'var(--text-muted)' }}>{tenant.slug}</div>
                  <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, alignItems: 'center', fontSize: 13 }}>
                    <span className={`badge ${tenant.status === 'active' ? 'badge-success' : 'badge-neutral'}`}>{tenant.status}</span>
                    <BillingSummary tenant={tenant} />
                  </div>
                  <WalletBalances tenant={tenant} />
                  <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 13, color: 'var(--text-muted)' }}>
                    <span>{t('tenants.memberCount', { count: tenant.memberCount })}</span>
                    <span>{t('tenants.agentHostCount', { count: tenant.agentHostCount })}</span>
                  </div>
                  <div style={{ fontSize: 13, color: 'var(--text-muted)' }}>{t('tenants.createdOn', { date: fmtDate(tenant.createdAt) })}</div>
                </div>
                <div><TenantDetailsButton tenantId={tenant.id} /></div>
                {expanded && <div style={{ borderTop: '1px solid var(--border-subtle)', paddingTop: 10 }}>{expansion(tenant)}</div>}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
