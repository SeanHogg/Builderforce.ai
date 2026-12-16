import { describe, it, expect, vi, beforeEach } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import * as navigation from 'next/navigation';
import { adminTenantDetailApi, type TenantOverview } from '@/lib/adminTenantDetailApi';
import TenantDetailDrawer from './TenantDetailDrawer';

const overview: TenantOverview = {
  tenant: {
    id: 7, name: 'Acme', slug: 'acme', status: 'active', plan: 'pro', effectivePlan: 'pro', isPaid: true, isTrialing: false,
    billingStatus: 'active', billingCycle: 'monthly', seatCount: 1, trialEndsAt: null, billingEmail: 'billing@acme.test',
  },
  legacyLimits: { onLegacyLimits: false, limitsEffectiveFrom: null, tokenDailyLimitOverride: null, premiumOverride: false },
  stripe: { customerIds: ['cus_1'], subscriptionId: 'sub_1' },
  wallets: [{ kind: 'ai_credits', balance: 420 }, { kind: 'api_usd', balance: -150 }],
  storage: { usedBytes: 100_000_000, capBytes: 1_000_000_000 },
  owners: [{ userId: 'u1', email: 'owner@acme.test', displayName: 'Owner' }],
};

function atUrl(query: string) {
  vi.spyOn(navigation, 'useSearchParams').mockReturnValue(new URLSearchParams(query) as unknown as ReturnType<typeof navigation.useSearchParams>);
}

describe('TenantDetailDrawer', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    vi.spyOn(adminTenantDetailApi, 'overview').mockResolvedValue(overview);
  });

  it('renders nothing open without a ?tenant= id', () => {
    atUrl('');
    render(<TenantDetailDrawer />);
    expect(screen.queryByTestId('tenant-detail-overview')).toBeNull();
  });

  it('renders the four tabs and the overview, with a Stripe dashboard link per customer', async () => {
    atUrl('tab=billing&tenant=7');
    render(<TenantDetailDrawer />);
    for (const tab of ['overview', 'billing', 'costs', 'members']) {
      expect(screen.getAllByText(`admin.tenantDetail.tabs.${tab}`).length).toBeGreaterThan(0);
    }
    expect(await screen.findByTestId('wallet-ai_credits')).toBeInTheDocument();
    const hrefs = screen.getAllByRole('link').map((a) => a.getAttribute('href'));
    expect(hrefs).toContain('https://dashboard.stripe.com/customers/cus_1');
  });

  it('regression: one byte format everywhere (2026-12-16) — storage reads by the shared byte rule', async () => {
    atUrl('tenant=7');
    render(<TenantDetailDrawer />);
    expect(await screen.findByText(/95\.4 MB/)).toBeInTheDocument();
    expect(screen.getByText(/953\.7 MB/)).toBeInTheDocument();
  });

  it('opens on the tab the URL names, and switching tabs keeps the workspace', async () => {
    vi.spyOn(adminTenantDetailApi, 'margin').mockResolvedValue({
      tenantId: 7, month: '2026-12', plan: 'pro', billingStatus: 'active', targetPct: 70, costOnly: false, stripeAvailable: true,
      revenue: { chargedCents: 1500, refundedCents: 0, netCents: 1500, chargeCount: 1 },
      aiCostByChannel: [{ channel: 'credits', costCents: 100 }, { channel: 'api', costCents: 0 }, { channel: 'byo', costCents: 0 }, { channel: 'auto', costCents: 0 }],
      containerMinutes: 10, storageBytes: 0,
      margin: { revenueCents: 1500, aiCostCents: 100, containerCostCents: 1, storageCostCents: 0, paymentFeeCents: 74, costCents: 175, marginPct: 88.3 },
    });
    atUrl('tenant=7&tenantTab=costs');
    render(<TenantDetailDrawer />);
    expect(await screen.findByTestId('costs-margin')).toBeInTheDocument();
    const router = navigation.useRouter();
    fireEvent.click(screen.getAllByText('admin.tenantDetail.tabs.members')[0]!);
    expect(router.push).toHaveBeenLastCalledWith(expect.stringContaining('tenant=7'), { scroll: false });
    expect(router.push).toHaveBeenLastCalledWith(expect.stringContaining('tenantTab=members'), { scroll: false });
  });
});
