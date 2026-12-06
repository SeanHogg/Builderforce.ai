// @vitest-environment jsdom
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('next-intl', async () => (await import('@/test/realCatalogTranslations')).realCatalogIntlMock(
  (await import('@/i18n/messages/en.json')).default as Record<string, unknown>,
));

const api = vi.hoisted(() => ({
  balance: vi.fn(),
  topUp: vi.fn(),
  autoReload: vi.fn(),
  saveAutoReload: vi.fn(),
  statement: vi.fn(),
}));
vi.mock('@/lib/apiBalanceClient', () => ({ apiBalanceApi: api }));
vi.mock('@/lib/useApiPriceCard', () => ({
  useApiPriceCard: () => ({ card: { minimumTopUpCents: 1000 }, error: null }),
}));

import { ApiBalanceCard } from './ApiBalanceCard';

describe('ApiBalanceCard', () => {
  beforeEach(() => {
    Object.values(api).forEach((fn) => fn.mockReset());
    api.balance.mockResolvedValue({ balanceCents: 4250, holdsCents: 120, nextExpiry: null });
  });

  it('shows the balance and what is held', async () => {
    render(<ApiBalanceCard />);
    await waitFor(() => expect(screen.getByText('$42.50')).toBeTruthy());
    expect(screen.getByText('$1.20')).toBeTruthy();
  });

  it('regression: a top-up below the minimum is refused before any checkout is created', async () => {
    const redirectTo = vi.fn();
    render(<ApiBalanceCard redirectTo={redirectTo} />);
    await waitFor(() => expect(api.balance).toHaveBeenCalled());
    fireEvent.change(screen.getByLabelText('Top-up amount (USD)'), { target: { value: '9.99' } });
    const button = screen.getByRole('button', { name: 'Top up' }) as HTMLButtonElement;
    expect(button.disabled).toBe(true);
    expect(screen.getAllByRole('alert').length).toBeGreaterThan(0);
    fireEvent.click(button);
    expect(api.topUp).not.toHaveBeenCalled();
    expect(redirectTo).not.toHaveBeenCalled();
  });

  it('opens Stripe checkout for an amount at the minimum', async () => {
    api.topUp.mockResolvedValue({ url: 'https://checkout.example/session' });
    const redirectTo = vi.fn();
    render(<ApiBalanceCard redirectTo={redirectTo} />);
    await waitFor(() => expect(api.balance).toHaveBeenCalled());
    fireEvent.change(screen.getByLabelText('Top-up amount (USD)'), { target: { value: '10' } });
    const button = screen.getByRole('button', { name: 'Top up' }) as HTMLButtonElement;
    expect(button.disabled).toBe(false);
    fireEvent.click(button);
    await waitFor(() => expect(redirectTo).toHaveBeenCalledWith('https://checkout.example/session'));
    expect(api.topUp).toHaveBeenCalledWith(1000);
  });

  it('reports a failed checkout instead of redirecting', async () => {
    api.topUp.mockRejectedValue(new Error('card declined'));
    const redirectTo = vi.fn();
    render(<ApiBalanceCard redirectTo={redirectTo} />);
    await waitFor(() => expect(api.balance).toHaveBeenCalled());
    fireEvent.change(screen.getByLabelText('Top-up amount (USD)'), { target: { value: '25' } });
    fireEvent.click(screen.getByRole('button', { name: 'Top up' }));
    await waitFor(() => expect(screen.getAllByRole('alert').some((el) => el.textContent === 'card declined')).toBe(true));
    expect(redirectTo).not.toHaveBeenCalled();
  });
});
