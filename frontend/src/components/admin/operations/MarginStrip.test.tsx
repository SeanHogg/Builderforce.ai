import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import { useRouter } from 'next/navigation';
import MarginStrip from './MarginStrip';
import { operationsApi, type MarginOverview } from './operationsClient';

const overview = (over: Partial<MarginOverview> = {}): MarginOverview => ({
  month: '2026-12',
  targetPct: 70,
  plans: [
    { plan: 'pro', revenueCents: 150000, aiCostCents: 20000, containerCostCents: 5000, storageCostCents: 1000, paymentFeeCents: 4500, marginPct: 79.7 },
    { plan: 'teams', revenueCents: 120000, aiCostCents: 60000, containerCostCents: 15000, storageCostCents: 2000, paymentFeeCents: 3600, marginPct: 33 },
  ],
  tenantsBelowTarget: [{ tenantId: '7', name: 'Acme Robotics', plan: 'teams', marginPct: 41 }],
  databases: [
    { project: 'core', bytes: 900_000_000, capBytes: 1_000_000_000 },
    { project: 'operational', bytes: 100_000_000, capBytes: 1_000_000_000 },
  ],
  computedAt: '2026-12-06T10:00:00.000Z',
  ...over,
});

describe('MarginStrip', () => {
  beforeEach(() => { vi.restoreAllMocks(); });
  afterEach(() => { vi.restoreAllMocks(); });

  it('lists tenants below the margin target and flags the plan under it', async () => {
    vi.spyOn(operationsApi, 'margin').mockResolvedValue(overview());
    render(<MarginStrip />);

    const list = await screen.findByTestId('tenants-below-target');
    expect(list.textContent).toContain('Acme Robotics');
    expect(screen.getByTestId('margin-plan-teams').textContent).toContain('admin.operations.margin.belowTarget');
    expect(screen.getByTestId('margin-plan-pro').textContent).not.toContain('admin.operations.margin.belowTarget');
  });

  it('shows each database against its cap and links to the vendor dashboards', async () => {
    vi.spyOn(operationsApi, 'margin').mockResolvedValue(overview());
    render(<MarginStrip />);

    expect(await screen.findByTestId('db-core')).toBeInTheDocument();
    expect(screen.getByTestId('db-operational')).toBeInTheDocument();
    const hrefs = screen.getAllByRole('link').map((a) => a.getAttribute('href'));
    expect(hrefs).toEqual(expect.arrayContaining(['https://dash.cloudflare.com', 'https://console.neon.tech']));
  });

  it('regression: one byte format everywhere (2026-12-16) — database sizes read by the shared byte rule', async () => {
    vi.spyOn(operationsApi, 'margin').mockResolvedValue(overview());
    render(<MarginStrip />);
    const core = await screen.findByTestId('db-core');
    expect(core.textContent).toContain('858.3 MB');
    expect(core.textContent).toContain('953.7 MB');
  });

  it('opens the workspace drawer on its Costs tab from a tenant under target', async () => {
    vi.spyOn(operationsApi, 'margin').mockResolvedValue(overview());
    render(<MarginStrip />);
    const row = await screen.findByRole('button', { name: /admin\.tenantDetail\.openCosts Acme Robotics/ });
    fireEvent.click(row);
    expect(useRouter().push).toHaveBeenLastCalledWith('/?tenant=7&tenantTab=costs', { scroll: false });
  });

  it('says so when no tenant is below target', async () => {
    vi.spyOn(operationsApi, 'margin').mockResolvedValue(overview({ tenantsBelowTarget: [] }));
    render(<MarginStrip />);

    expect(await screen.findByText('admin.operations.margin.noneBelow')).toBeInTheDocument();
  });
});
