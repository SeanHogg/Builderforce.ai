import { render, screen, waitFor, within } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import type { AdminTenant } from '@/lib/adminApi';

const tenant = (over: Partial<AdminTenant>): AdminTenant => ({
  id: 1, name: 'ws', slug: 'ws', status: 'active', plan: 'free', effectivePlan: 'free', isPaid: false, isTrialing: false,
  trialEndsAt: null, legacyLimits: false, billingStatus: 'none', billingCycle: null, billingEmail: null, billingUpdatedAt: null,
  seatCount: null, createdAt: '2026-12-01T00:00:00Z', memberCount: 1, agentHostCount: 0, tenantUsageOverride: null,
  premiumOverride: false, managedAgentHost: 'none', apiWalletBalanceCents: 0, aiCreditsBalance: 0,
  discountCode: null, discountPercentOff: null, discountDurationYears: null, discountStatus: null, discountAppliedAt: null,
  ...over,
});

const TENANTS = [
  tenant({ id: 1, name: 'Teams Co', plan: 'teams', effectivePlan: 'teams', isPaid: true, billingStatus: 'active' }),
  tenant({ id: 2, name: 'Pro Co', plan: 'pro', effectivePlan: 'pro', isPaid: true, billingStatus: 'active' }),
  tenant({ id: 3, name: 'Trial Co', plan: 'pro', effectivePlan: 'pro', isTrialing: true, billingStatus: 'trialing', trialEndsAt: '2026-12-20T00:00:00Z' }),
  tenant({ id: 4, name: 'Free Co' }),
];

vi.mock('@/lib/adminApi', () => ({
  adminApi: {
    tenants: async () => TENANTS,
    errors: async () => ({ errors: [] }),
    discountCodes: async () => [],
  },
}));
const openTenantDetail = vi.fn();
vi.mock('@/components/admin/tenantDetail/useOpenTenantDetail', () => ({ useOpenTenantDetail: () => openTenantDetail }));

const { default: BillingPanel } = await import('./BillingPanel');

const cardValue = (label: string) => within(screen.getByText(label).closest('.health-card') as HTMLElement).getByText(/^\d+$/).textContent;

describe('BillingPanel', () => {
  it('regression: counts a paying Teams workspace as paid and keeps it out of the upgrade leads', async () => {
    render(<BillingPanel />);
    await waitFor(() => expect(screen.getByText('admin.billing.paidWorkspaces')).toBeInTheDocument());

    expect(cardValue('admin.billing.paidWorkspaces')).toBe('2');
    // Leads: the trial and the free workspace — never a paying one.
    expect(cardValue('admin.billing.upgradeLeads')).toBe('2');
    expect(screen.getByText('admin.tenants.trialEnds', { exact: false })).toBeInTheDocument();
  });

  it('opens the workspace detail drawer from a row', async () => {
    render(<BillingPanel />);
    await waitFor(() => expect(screen.getAllByText('admin.common.details').length).toBeGreaterThan(0));
    screen.getAllByText('admin.common.details')[0].click();
    expect(openTenantDetail).toHaveBeenCalledWith(1);
  });
});
