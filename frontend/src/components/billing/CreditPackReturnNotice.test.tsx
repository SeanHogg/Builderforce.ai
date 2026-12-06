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

import { CreditPackReturnNotice } from './CreditPackReturnNotice';

describe('CreditPackReturnNotice', () => {
  beforeEach(() => { nav.replace.mockReset(); completeCreditPack.mockReset(); });

  it('regression: a returned credit-pack session is settled once, announced, and taken off the address', async () => {
    nav.query = 'credits=cs_42&tab=x';
    completeCreditPack.mockResolvedValue({ applied: true, credited: 1000, balance: 1200 });
    render(<CreditPackReturnNotice />);
    await waitFor(() => expect(screen.getByRole('status').textContent).toContain('added'));
    expect(completeCreditPack).toHaveBeenCalledTimes(1);
    expect(completeCreditPack).toHaveBeenCalledWith('cs_42');
    expect(nav.replace).toHaveBeenCalledWith('/billing?tab=x');
  });

  it('says so, without calling the API, when the buyer cancelled', async () => {
    nav.query = 'credits=cancelled';
    render(<CreditPackReturnNotice />);
    await waitFor(() => expect(screen.getByRole('status').textContent).toContain('cancelled'));
    expect(completeCreditPack).not.toHaveBeenCalled();
  });

  it('reports a failed settlement as an alert', async () => {
    nav.query = 'credits=cs_bad';
    completeCreditPack.mockRejectedValue(new Error('nope'));
    render(<CreditPackReturnNotice />);
    await waitFor(() => expect(screen.getByRole('alert').textContent).toContain('failed'));
  });

  it('renders nothing when there is no return to settle', () => {
    nav.query = '';
    const { container } = render(<CreditPackReturnNotice />);
    expect(container.textContent).toBe('');
    expect(completeCreditPack).not.toHaveBeenCalled();
  });
});
