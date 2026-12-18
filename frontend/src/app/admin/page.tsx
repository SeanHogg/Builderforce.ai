'use client';

import { useEffect } from 'react';
import dynamic from 'next/dynamic';
import { useTranslations } from 'next-intl';
import { useRouter, useSearchParams } from 'next/navigation';
import { useAuth } from '@/lib/AuthContext';
import { hasSession, useRequireSession } from '@/lib/useRequireSession';
import PageContainer from '@/components/PageContainer';
import { EmulationLauncherProvider } from '@/components/admin/EmulationLauncher';
import { DestinationIndex } from '@/components/shell/DestinationIndex';
import { adminSubHref, resolveAdminRoute } from '@/lib/adminGroups';
import { TenantApiKeysAdminTab } from '@/components/admin/TenantApiKeysAdminTab';
import { LlmTracesPanel } from './LlmTracesPanel';
import HealthPanel from '@/components/admin/panels/HealthPanel';
import OperationsPanel from '@/components/admin/operations/OperationsPanel';
import BillingPanel from '@/components/admin/panels/BillingPanel';
import UsagePanel from '@/components/admin/panels/UsagePanel';
import LlmRatingsPanel from '@/components/admin/panels/LlmRatingsPanel';
import UsersPanel from '@/components/admin/panels/UsersPanel';
import CreationSessionsPanel from '@/components/admin/panels/CreationSessionsPanel';
import TenantsPanel from '@/components/admin/panels/TenantsPanel';
import SecurityPanel from '@/components/admin/panels/SecurityPanel';
import SuspectAccountsPanel from '@/components/admin/panels/SuspectAccountsPanel';
import LegalPanel from '@/components/admin/panels/LegalPanel';
import NewsletterPanel from '@/components/admin/panels/NewsletterPanel';
import ReleaseNotesPanel from '@/components/admin/panels/ReleaseNotesPanel';
import InsightsPanelHost from '@/components/admin/panels/InsightsPanelHost';
import InsightsOpsPanel from '@/components/admin/panels/InsightsOpsPanel';
import SalesLeadsPanel from '@/components/admin/panels/SalesLeadsPanel';
import BroadcastsPanel from '@/components/admin/panels/BroadcastsPanel';
import SalesCommissionsPanel from '@/components/admin/panels/SalesCommissionsPanel';
import PrivacyPanel from '@/components/admin/panels/PrivacyPanel';
import PersonasPanel from '@/components/admin/panels/PersonasPanel';
import GovernancePanel from '@/components/admin/panels/GovernancePanel';
import PermissionsPanel from '@/components/admin/panels/PermissionsPanel';
import ModulesPanel from '@/components/admin/panels/ModulesPanel';
import ImpersonationSessionsPanel from '@/components/admin/panels/ImpersonationSessionsPanel';
import AuditLogPanel from '@/components/admin/panels/AuditLogPanel';
import ErrorsPanel from '@/components/admin/panels/ErrorsPanel';
import TokenPanel from '@/components/admin/panels/TokenPanel';
import FeedbackPanel from '@/components/admin/panels/FeedbackPanel';
import PricingPanel from '@/components/admin/panels/PricingPanel';
import OutcomeMetricsPanel from '@/components/admin/panels/OutcomeMetricsPanel';
import EmailDeliveriesPanel from '@/components/admin/panels/EmailDeliveriesPanel';
import ManagedAgentHostsPanel from '@/components/admin/panels/ManagedAgentHostsPanel';
import ProofQueuePanel from '@/components/admin/panels/ProofQueuePanel';
import PilotReportPanel from '@/components/admin/panels/PilotReportPanel';
import FeatureDemandPanel from '@/components/admin/panels/FeatureDemandPanel';

/** The workspace detail drawer (`?tenant=`), opened from any panel; loaded only when /admin renders. */
const TenantDetailDrawer = dynamic(() => import('@/components/admin/tenantDetail/TenantDetailDrawer'), { ssr: false });

/**
 * Platform Admin shell — a THIN router.
 *
 * The 19 admin capabilities are consolidated into 10 top-level GROUPS (see
 * `ADMIN_GROUP_META`); each group's sub-views are the shared shell <ShellIndex>
 * bar's tabs, and within a group the shared <DestinationIndex> switches sub-views via
 * `?sub=`. This page owns no state: it resolves `?tab=`/`?sub=` to a group + sub
 * and renders the matching self-fetching panel (`components/admin/panels/*`).
 */

// subKey → its panel. subKeys are globally unique across all groups (see
// ADMIN_GROUP_META), so one flat registry covers every sub-view.
const ADMIN_PANELS: Record<string, () => React.JSX.Element> = {
  health: HealthPanel,
  operations: OperationsPanel,
  outcomes: OutcomeMetricsPanel,
  directory: UsersPanel,
  creationSessions: CreationSessionsPanel,
  security: SecurityPanel,
  suspectAccounts: SuspectAccountsPanel,
  emulation: ImpersonationSessionsPanel,
  tenants: TenantsPanel,
  permissions: PermissionsPanel,
  modules: ModulesPanel,
  usage: UsagePanel,
  llmRatings: LlmRatingsPanel,
  traces: LlmTracesPanel,
  personas: PersonasPanel,
  governance: GovernancePanel,
  legal: LegalPanel,
  privacy: PrivacyPanel,
  billing: BillingPanel,
  pricing: PricingPanel,
  newsletter: NewsletterPanel,
  releaseNotes: ReleaseNotesPanel,
  visitors: InsightsPanelHost,
  insightsOps: InsightsOpsPanel,
  salesLeads: SalesLeadsPanel,
  broadcasts: BroadcastsPanel,
  salesCommissions: SalesCommissionsPanel,
  managedAgentHosts: ManagedAgentHostsPanel,
  proofQueue: ProofQueuePanel,
  pilotReport: PilotReportPanel,
  featureDemand: FeatureDemandPanel,
  errors: ErrorsPanel,
  emailDeliveries: EmailDeliveriesPanel,
  audit: AuditLogPanel,
  apiKeys: () => <TenantApiKeysAdminTab active />,
  token: TokenPanel,
  feedback: FeedbackPanel,
};

export default function AdminPage() {
  const tAdmin = useTranslations('admin');
  const router = useRouter();
  const searchParams = useSearchParams();
  const { user, isAuthenticated } = useAuth();
  const isSuperadmin = Boolean(user?.isSuperadmin);

  const allowed = hasSession(useRequireSession({ returnTo: '/admin', requireTenant: false }));

  useEffect(() => {
    if (!allowed || isSuperadmin) return;
    router.replace('/dashboard');
  }, [allowed, isSuperadmin, router]);

  if (!allowed || !isSuperadmin) return null;

  const { group, sub } = resolveAdminRoute(searchParams?.get('tab') ?? '', searchParams?.get('sub') ?? '');
  const Panel = ADMIN_PANELS[sub.subKey] ?? HealthPanel;

  return (
    <PageContainer>
      {/* `.admin-page` remains the styling context: several CSS rules are scoped
          under it (.admin-page .health-grid / .badge / .btn-ghost / .admin-select
          / .admin-token-*), so the extracted panels inherit the same look. */}
      <div className="admin-page">
        {/* One provider owns the emulate flow so Users / Tenants / the user drawer
            can launch it without prop-drilling a callback + modal state. */}
        <EmulationLauncherProvider>
          {/* The group's sub-views through the ONE index (PRD 21 §3.4) — the
              thin adapter it used to go through is deleted. */}
          <DestinationIndex
            items={group.subs.map((entry) => ({
              id: entry.id,
              label: tAdmin(`sub.${entry.subKey}`),
              icon: entry.icon,
              href: adminSubHref(group.id, entry.id),
            }))}
            activeId={sub.id}
            ariaLabel={tAdmin('subnavLabel')}
            style={{ marginBottom: 20 }}
          />
          <Panel />
          <TenantDetailDrawer />
        </EmulationLauncherProvider>
      </div>
    </PageContainer>
  );
}
