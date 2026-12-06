// @vitest-environment jsdom
import { render, screen, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const nav = vi.hoisted(() => ({ query: '', replace: vi.fn() }));
vi.mock('next/navigation', () => ({
  useRouter: () => ({ replace: nav.replace }),
  usePathname: () => '/billing',
  useSearchParams: () => new URLSearchParams(nav.query),
}));
const completeCreditPack = vi.hoisted(() => vi.fn());
vi.mock('@/lib/creditPacks', () => ({ completeCreditPack }));
const completeTopUp = vi.hoisted(() => vi.fn());
vi.mock('@/lib/apiBalanceClient', () => ({ apiBalanceApi: { completeTopUp } }));

import { PrepaidReturnNotice } from './PrepaidReturnNotice';

describe('PrepaidReturnNotice', () => {
  beforeEach(() => { nav.replace.mockReset(); completeCreditPack.mockReset(); completeTopUp.mockReset(); });

  it('regression: a returned credit-pack session is settled once, announced, and taken off the address', async () => {
    nav.query = 'credits=cs_42&tab=x';
    completeCreditPack.mockResolvedValue({ applied: true, credited: 1000, balance: 1200 });
    render(<PrepaidReturnNotice />);
    await waitFor(() => expect(screen.getByRole('status').textContent).toContain('added'));
    expect(completeCreditPack).toHaveBeenCalledTimes(1);
    expect(completeCreditPack).toHaveBeenCalledWith('cs_42');
    expect(nav.replace).toHaveBeenCalledWith('/billing?tab=x');
  });

  it('says so, without calling the API, when the buyer cancelled', async () => {
    nav.query = 'credits=cancelled';
    render(<PrepaidReturnNotice />);
    await waitFor(() => expect(screen.getByRole('status').textContent).toContain('cancelled'));
    expect(completeCreditPack).not.toHaveBeenCalled();
  });

  it('reports a failed settlement as an alert', async () => {
    nav.query = 'credits=cs_bad';
    completeCreditPack.mockRejectedValue(new Error('nope'));
    render(<PrepaidReturnNotice />);
    await waitFor(() => expect(screen.getByRole('alert').textContent).toContain('failed'));
  });

  it('regression: a returned API top-up session is settled against the API wallet, announced, and the balance is told to refresh', async () => {
    nav.query = 'apiBalance=cs_api&tab=x';
    completeTopUp.mockResolvedValue({ applied: true, credited: 2000, balance: 2500 });
    const refreshed = vi.fn();
    window.addEventListener('builderforce:api-balance-changed', refreshed);
    render(<PrepaidReturnNotice />);
    await waitFor(() => expect(screen.getByRole('status').textContent).toContain('apiTopUpReturn.added'));
    expect(completeTopUp).toHaveBeenCalledTimes(1);
    expect(completeTopUp).toHaveBeenCalledWith('cs_api');
    expect(completeCreditPack).not.toHaveBeenCalled();
    expect(refreshed).toHaveBeenCalledTimes(1);
    expect(nav.replace).toHaveBeenCalledWith('/billing?tab=x');
    window.removeEventListener('builderforce:api-balance-changed', refreshed);
  });

  it('says so, without calling the API, when an API top-up was cancelled', async () => {
    nav.query = 'apiBalance=cancelled';
    render(<PrepaidReturnNotice />);
    await waitFor(() => expect(screen.getByRole('status').textContent).toContain('apiTopUpReturn.cancelled'));
    expect(completeTopUp).not.toHaveBeenCalled();
  });

  it('reports a failed API top-up settlement as an alert', async () => {
    nav.query = 'apiBalance=cs_bad';
    completeTopUp.mockRejectedValue(new Error('nope'));
    render(<PrepaidReturnNotice />);
    await waitFor(() => expect(screen.getByRole('alert').textContent).toContain('apiTopUpReturn.failed'));
  });

  it('renders nothing when there is no return to settle', () => {
    nav.query = '';
    const { container } = render(<PrepaidReturnNotice />);
    expect(container.textContent).toBe('');
    expect(completeCreditPack).not.toHaveBeenCalled();
  });
});
