import { useState } from 'react';
import { useTranslations } from 'next-intl';
import { adminApi, type AdminManagedAgentHostRequest, type ManagedAgentHostRequestStatus } from '@/lib/adminApi';
import { AdminError, AdminLoading, AdminPanelHeader, errText, useAdminData, useAdminFormat } from '@/components/admin/adminShared';
import { TenantDetailsButton } from '@/components/admin/AdminTenantBadges';
import { useConfirm } from '@/components/ConfirmProvider';
import { InlineConfirmButton } from '@/components/InlineConfirmButton';
import type { CollectionDescriptor } from '@/components/collection/descriptor';
import { LocalCollection } from '@/components/pm/LocalCollection';
import { useMoneyFormat } from '@/lib/useMoneyFormat';
import { MANAGED_HOST_ACTIONS, MANAGED_HOST_STATUSES, statusKey, type ManagedHostAction } from './managedAgentHostActions';

const STATUS_BADGE: Record<string, string> = { active: 'badge-success', failed: 'badge-danger', provisioning: 'badge-warning', pending: 'badge-warning' };

/**
 * Admin ▸ Growth ▸ Managed AgentHosts — the operator's provisioning queue: who asked for
 * a hosted AgentHost, what their add-on pays, and the moves along the provisioning path.
 */
export default function ManagedAgentHostsPanel() {
  const t = useTranslations('admin.managedAgentHosts');
  const { fmtDateTime } = useAdminFormat();
  const { formatCents } = useMoneyFormat();
  const confirm = useConfirm();
  const [status, setStatus] = useState<ManagedAgentHostRequestStatus | ''>('');
  const [hostIds, setHostIds] = useState<Record<number, string>>({});
  const [busyId, setBusyId] = useState<number | null>(null);
  const { data, loading, error, reload, setError } = useAdminData(() => adminApi.managedAgentHosts(status || undefined), [status]);
  const requests = data ?? [];

  const run = async (request: AdminManagedAgentHostRequest, action: ManagedHostAction) => {
    const agentHostId = action.needsAgentHostId ? Number(hostIds[request.id]) : null;
    if (action.needsAgentHostId && !(Number.isInteger(agentHostId) && agentHostId! > 0)) {
      setError(t('agentHostIdRequired'));
      return;
    }
    if (action.destructive && !(await confirm({
      title: t(action.labelKey),
      message: t('confirmFail', { name: request.agentHostName, workspace: request.tenantName ?? String(request.tenantId) }),
      confirmLabel: t(action.labelKey),
      destructive: true,
    }))) return;
    setBusyId(request.id);
    try {
      await adminApi.updateManagedAgentHost(request.id, { status: action.to, agentHostId });
      reload();
    } catch (e) {
      setError(errText(e));
    } finally {
      setBusyId(null);
    }
  };

  if (loading && !data) return <AdminLoading />;

  type Row = AdminManagedAgentHostRequest;
  const workspace = (request: Row) => (
    <div>
      <div>{request.tenantName ?? `#${request.tenantId}`}</div>
      <TenantDetailsButton tenantId={request.tenantId} />
    </div>
  );
  const host = (request: Row) => (
    <div>
      <div>{request.agentHostName}</div>
      <div className="text-muted" style={{ fontSize: 12 }}>
        {[request.region, request.agentHostId != null ? t('linkedHost', { id: request.agentHostId }) : null].filter(Boolean).join(' · ')}
      </div>
    </div>
  );
  const statusBadge = (request: Row) => <span className={`badge ${STATUS_BADGE[request.status] ?? 'badge-neutral'}`}>{t(statusKey(request.status))}</span>;
  const addOn = (request: Row) => (
    <span style={{ fontSize: 13 }}>
      {request.entitlementStatus === 'none' ? t('noAddOn') : t('addOn', {
        status: t(`addOnStatus.${request.entitlementStatus}`),
        count: request.entitlementQuantity,
        price: formatCents(request.monthlyCents),
      })}
    </span>
  );
  const actions = (request: Row) => (
    <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', alignItems: 'center' }}>
      {MANAGED_HOST_ACTIONS.filter((action) => action.from === request.status).map((action) => (
        action.destructive ? (
          <button key={action.to} type="button" className="btn-ghost" title={t(action.hintKey)} disabled={busyId === request.id} onClick={() => { void run(request, action); }}>
            {t(action.labelKey)}
          </button>
        ) : (
          <span key={action.to} style={{ display: 'inline-flex', gap: 6, alignItems: 'center' }}>
            {action.needsAgentHostId && (
              <input
                className="admin-select"
                inputMode="numeric"
                style={{ width: 110 }}
                aria-label={t('agentHostIdLabel')}
                placeholder={t('agentHostIdLabel')}
                value={hostIds[request.id] ?? ''}
                onChange={(e) => setHostIds((prev) => ({ ...prev, [request.id]: e.target.value }))}
              />
            )}
            <InlineConfirmButton className="btn-ghost" disabled={busyId === request.id} hint={t(action.hintKey)} onConfirm={() => run(request, action)}>
              {t(action.labelKey)}
            </InlineConfirmButton>
          </span>
        )
      ))}
    </div>
  );
  const byText = (pick: (r: Row) => string) => (a: Row, b: Row) => pick(a).localeCompare(pick(b));
  const descriptor: CollectionDescriptor<Row> = {
    entity: null,
    surfaceKey: 'admin.managedAgentHosts',
    rowId: (r) => String(r.id),
    label: (r) => r.agentHostName,
    defaultView: 'table',
    defaultSort: { key: 'created', dir: 'desc' },
    emptyKey: 'empty',
    columns: [
      { key: 'workspace', header: t('colWorkspace'), compare: byText((r) => r.tenantName ?? String(r.tenantId)), cell: workspace },
      { key: 'host', header: t('colHost'), compare: byText((r) => r.agentHostName), cell: host },
      { key: 'status', header: t('colStatus'), compare: byText((r) => r.status), cell: statusBadge },
      { key: 'addOn', header: t('colAddOn'), cell: addOn },
      { key: 'created', header: t('colCreated'), compare: byText((r) => r.createdAt), cell: (r) => <span className="text-muted">{fmtDateTime(r.createdAt)}</span> },
      { key: 'updated', header: t('colUpdated'), compare: byText((r) => r.updatedAt), cell: (r) => <span className="text-muted">{fmtDateTime(r.updatedAt)}</span> },
      { key: 'actions', header: t('colActions'), cell: actions },
    ],
    card: (r) => (
      <div style={{ display: 'grid', gap: 8 }}>
        {host(r)}
        {workspace(r)}
        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>{statusBadge(r)}{addOn(r)}</div>
        <div className="text-muted" style={{ fontSize: 12 }}>{fmtDateTime(r.updatedAt)}</div>
        {actions(r)}
      </div>
    ),
  };

  return (
    <div>
      <AdminPanelHeader
        title={t('title')}
        subtitle={t('subtitle')}
        count={t('count', { count: requests.length })}
        onRefresh={reload}
        actions={(
          <select className="admin-select" aria-label={t('filterLabel')} value={status} onChange={(e) => setStatus(e.target.value as ManagedAgentHostRequestStatus | '')}>
            <option value="">{t('allStatuses')}</option>
            {MANAGED_HOST_STATUSES.map((s) => <option key={s} value={s}>{t(statusKey(s))}</option>)}
          </select>
        )}
      />
      <AdminError message={error} />
      {requests.length === 0 ? (
        <p className="text-muted" style={{ padding: 24 }}>{t('empty')}</p>
      ) : (
        <LocalCollection descriptor={descriptor} rows={requests} searchText={(r) => `${r.tenantName ?? r.tenantId} ${r.agentHostName} ${r.region ?? ''}`} />
      )}
    </div>
  );
}
