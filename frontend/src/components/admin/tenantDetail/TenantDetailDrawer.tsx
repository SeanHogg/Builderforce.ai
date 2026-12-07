/**
 * The superadmin WORKSPACE DETAIL drawer — mounted once by `/admin`, opened from any panel with
 * `useOpenTenantDetail()(id)` (the `?tenant=` param) and optionally on a tab (`?tenantTab=`).
 * Each tab is a self-fetching view; the drawer only owns which one is showing.
 */
import { useTranslations } from 'next-intl';
import { SlideOutPanel } from '@/components/SlideOutPanel';
import { AdminError, AdminLoading, useAdminData } from '../adminShared';
import { adminTenantDetailApi, type TenantOverview } from '@/lib/adminTenantDetailApi';
import {
  TENANT_DETAIL_TABS,
  useOpenTenantDetailTab,
  useTenantDetailId,
  useTenantDetailTab,
  type TenantDetailTab,
} from './useOpenTenantDetail';
import { tabLabelKey } from './tenantDetailLabels';
import TenantOverviewTab from './TenantOverviewTab';
import TenantBillingHistoryTab from './TenantBillingHistoryTab';
import TenantCostsTab from './TenantCostsTab';
import TenantMembersTab from './TenantMembersTab';

export default function TenantDetailDrawer() {
  const t = useTranslations('admin.tenantDetail');
  const tenantId = useTenantDetailId();
  const tab = useTenantDetailTab();
  const open = useOpenTenantDetailTab();
  const overview = useAdminData<TenantOverview | null>(
    () => (tenantId ? adminTenantDetailApi.overview(tenantId) : Promise.resolve(null)),
    [tenantId],
  );
  const name = overview.data?.tenant.name;

  return (
    <SlideOutPanel
      open={tenantId != null}
      onClose={() => open(null)}
      title={name ? t('title', { name }) : t('titleLoading')}
      width="wide"
      widthStorageKey="admin-tenant-detail"
      tabs={TENANT_DETAIL_TABS.map((id) => ({ id, label: t(tabLabelKey(id)) }))}
      activeTabId={tab}
      onTabChange={(id) => tenantId && open(tenantId, id as TenantDetailTab)}
    >
      {tenantId != null && (
        <div data-testid={`tenant-detail-${tab}`}>
          {tab === 'overview' && (
            overview.loading && !overview.data ? <AdminLoading />
              : overview.error ? <AdminError message={overview.error} />
                : overview.data && <TenantOverviewTab overview={overview.data} />
          )}
          {tab === 'billing' && <TenantBillingHistoryTab tenantId={tenantId} workspaceName={name ?? ''} />}
          {tab === 'costs' && <TenantCostsTab tenantId={tenantId} />}
          {tab === 'members' && <TenantMembersTab tenantId={tenantId} />}
        </div>
      )}
    </SlideOutPanel>
  );
}
