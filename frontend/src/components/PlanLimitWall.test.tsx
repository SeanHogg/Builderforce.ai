import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import type { ReactNode } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { PLAN_LIMIT_CODES, type PlanLimitAction, type PlanLimitCode } from '@builderforce/spend-contract';

const push = vi.fn();
vi.mock('next/navigation', () => ({ useRouter: () => ({ push, replace: vi.fn() }) }));
vi.mock('next-intl', () => ({
  useLocale: () => 'en',
  useTranslations: () => Object.assign(
    (key: string, values?: Record<string, unknown>) => (values ? `${key}|${JSON.stringify(values)}` : key),
    { has: () => true, rich: (key: string) => key },
  ),
}));
vi.mock('@/components/SlideOutPanel', () => ({
  SlideOutPanel: ({ open, title, children }: { open: boolean; title?: ReactNode; children: ReactNode }) =>
    open ? <aside role="dialog"><h2>{title}</h2>{children}</aside> : null,
}));
vi.mock('@/lib/creditPacks', () => ({
  fetchCreditPacks: vi.fn(async () => [{ id: 'p10', amountCents: 1000, units: 1000 }]),
  startCreditPackCheckout: vi.fn(async () => 'https://checkout.example/session'),
}));

import { PlanLimitWallHost } from './PlanLimitWall';
import { usePlanLimitWall } from './usePlanLimitWall';
import { PlanLimitError, planLimitErrorFromResponse } from '@/lib/planLimitError';
import { closePlanLimitWall } from '@/lib/planLimitWallStore';

function refusal(code: PlanLimitCode, actions: PlanLimitAction[], extra: Record<string, unknown> = {}) {
  return new PlanLimitError({ error: code, code, plan: 'free', actions, ...extra });
}

function Opener({ error }: { error: PlanLimitError }) {
  const { report } = usePlanLimitWall();
  return <button type="button" onClick={() => report(error)}>open</button>;
}

afterEach(() => { act(() => closePlanLimitWall()); push.mockReset(); });

describe('usePlanLimitWall', () => {
  it.each(PLAN_LIMIT_CODES)('opens the wall for %s with that code\'s copy', (code) => {
    render(<><Opener error={refusal(code, ['upgrade'])} /><PlanLimitWallHost /></>);
    expect(screen.queryByRole('dialog')).toBeNull();
    fireEvent.click(screen.getByText('open'));
    expect(screen.getByRole('dialog').textContent).toContain(`${code}.title`);
    expect(screen.getByRole('dialog').textContent).toContain(`${code}.body`);
  });

  it('reports false and opens nothing for an error that is not a plan limit', () => {
    let result: boolean | null = null;
    function Probe() {
      const { report } = usePlanLimitWall();
      return <button type="button" onClick={() => { result = report(new Error('boom')); }}>probe</button>;
    }
    render(<><Probe /><PlanLimitWallHost /></>);
    fireEvent.click(screen.getByText('probe'));
    expect(result).toBe(false);
    expect(screen.queryByRole('dialog')).toBeNull();
  });

  it('runs onClose once when the wall is dismissed', () => {
    const onClose = vi.fn();
    function WithClose() {
      const { report } = usePlanLimitWall({ onClose });
      return <button type="button" onClick={() => report(refusal('storage_cap_reached', ['upgrade']))}>open</button>;
    }
    render(<><WithClose /><PlanLimitWallHost /></>);
    fireEvent.click(screen.getByText('open'));
    fireEvent.click(screen.getByText('dismiss'));
    expect(onClose).toHaveBeenCalledTimes(1);
    expect(screen.queryByRole('dialog')).toBeNull();
  });
});

describe('the one plan-limit wall', () => {
  it('regression: a 402 storage_cap_reached opens the wall with Manage storage and Upgrade', async () => {
    render(<PlanLimitWallHost />);
    const body = { error: 'storage_cap_reached', code: 'storage_cap_reached', plan: 'free', used: 5, limit: 5, unit: 'bytes', actions: ['manage_storage', 'upgrade'] };
    await act(async () => {
      await planLimitErrorFromResponse(new Response(JSON.stringify(body), { status: 402 }));
    });
    const dialog = screen.getByRole('dialog');
    expect(dialog.textContent).toContain('storage_cap_reached.title');
    expect(screen.getByText('actions.manageStorage')).toBeTruthy();
    expect(screen.getByText('actions.upgrade')).toBeTruthy();
    expect(screen.queryByText('actions.buyCredits')).toBeNull();
    fireEvent.click(screen.getByText('actions.upgrade'));
    expect(push).toHaveBeenCalledWith('/pricing?upgrade=pro');
  });

  it('regression: a 402 ai_credits_exhausted shows Buy credits and its pack list', async () => {
    render(<PlanLimitWallHost />);
    const body = { error: 'ai_credits_exhausted', code: 'ai_credits_exhausted', plan: 'pro', used: 500, limit: 500, unit: 'credits', actions: ['buy_credits', 'upgrade'] };
    await act(async () => {
      await planLimitErrorFromResponse(new Response(JSON.stringify(body), { status: 402 }));
    });
    fireEvent.click(screen.getByText('actions.buyCredits'));
    await waitFor(() => expect(screen.getByText(/packLine/)).toBeTruthy());
    expect(screen.getByText('actions.upgrade')).toBeTruthy();
  });

  it('a legacy 402 without a plan-limit code does not open the wall by itself', async () => {
    render(<PlanLimitWallHost />);
    await act(async () => {
      await planLimitErrorFromResponse(new Response(JSON.stringify({ error: 'Upgrade required', upgradeRequired: true }), { status: 402 }));
    });
    expect(screen.queryByRole('dialog')).toBeNull();
  });

  it('formats the contract-named top-up and storage actions', () => {
    render(<><Opener error={refusal('api_balance_exhausted', ['top_up_api', 'upgrade'])} /><PlanLimitWallHost /></>);
    fireEvent.click(screen.getByText('open'));
    fireEvent.click(screen.getByText('actions.topUpApi'));
    expect(push).toHaveBeenCalledWith('/settings/api-keys');
  });
});
