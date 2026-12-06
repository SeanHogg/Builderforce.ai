// @vitest-environment jsdom
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('next-intl', async () => (await import('@/test/realCatalogTranslations')).realCatalogIntlMock(
  (await import('@/i18n/messages/en.json')).default as Record<string, unknown>,
));

const api = vi.hoisted(() => ({ autoReload: vi.fn(), saveAutoReload: vi.fn() }));
vi.mock('@/lib/apiBalanceClient', () => ({ apiBalanceApi: api }));
vi.mock('@/lib/useApiPriceCard', () => ({ useApiPriceCard: () => ({ card: { minimumTopUpCents: 1000 }, error: null }) }));

import { ApiAutoReloadPanel } from './ApiAutoReloadPanel';

const unset = { enabled: false, thresholdCents: null, reloadCents: null, monthlyCeilingCents: null, hasSavedCard: false, disabledReason: null };

describe('ApiAutoReloadPanel', () => {
  beforeEach(() => { api.autoReload.mockReset(); api.saveAutoReload.mockReset(); });

  it('regression: unset (null) amounts are empty inputs with placeholders, and no saved card blocks enabling', async () => {
    api.autoReload.mockResolvedValue(unset);
    render(<ApiAutoReloadPanel open onClose={vi.fn()} />);
    await waitFor(() => expect(screen.getByTestId('no-saved-card')).toBeTruthy());
    const threshold = screen.getByLabelText(/falls below/i) as HTMLInputElement;
    expect(threshold.value).toBe('');
    expect(threshold.placeholder).toBe('10.00');
    expect((screen.getByLabelText(/reload automatically/i) as HTMLInputElement).disabled).toBe(true);
    expect((screen.getByRole('button', { name: 'Save' }) as HTMLButtonElement).disabled).toBe(false);
  });

  it('allows enabling once a card exists, but only with all three amounts', async () => {
    api.autoReload.mockResolvedValue({ ...unset, hasSavedCard: true });
    render(<ApiAutoReloadPanel open onClose={vi.fn()} />);
    const toggle = await waitFor(() => {
      const el = screen.getByLabelText(/reload automatically/i) as HTMLInputElement;
      expect(el.disabled).toBe(false);
      return el;
    });
    fireEvent.click(toggle);
    expect((screen.getByRole('button', { name: 'Save' }) as HTMLButtonElement).disabled).toBe(true);
    fireEvent.change(screen.getByLabelText(/falls below/i), { target: { value: '5' } });
    fireEvent.change(screen.getByLabelText(/reload amount/i), { target: { value: '20' } });
    fireEvent.change(screen.getByLabelText(/monthly ceiling/i), { target: { value: '100' } });
    api.saveAutoReload.mockResolvedValue({ ...unset, hasSavedCard: true, enabled: true, thresholdCents: 500, reloadCents: 2000, monthlyCeilingCents: 10000 });
    fireEvent.click(screen.getByRole('button', { name: 'Save' }));
    await waitFor(() => expect(api.saveAutoReload).toHaveBeenCalledWith({ enabled: true, thresholdCents: 500, reloadCents: 2000, monthlyCeilingCents: 10000 }));
  });

  it('regression: a platform-disabled rule shows its localized reason', async () => {
    api.autoReload.mockResolvedValue({ ...unset, hasSavedCard: true, disabledReason: 'card_declined' });
    render(<ApiAutoReloadPanel open onClose={vi.fn()} />);
    await waitFor(() => expect(screen.getByRole('alert').textContent).toMatch(/card was declined/i));
  });

  it('falls back to a generic message for a reason it has no text for', async () => {
    api.autoReload.mockResolvedValue({ ...unset, hasSavedCard: true, disabledReason: 'something_new' });
    render(<ApiAutoReloadPanel open onClose={vi.fn()} />);
    await waitFor(() => expect(screen.getByRole('alert').textContent).toBe('Auto-reload was turned off.'));
  });
});
