// @vitest-environment jsdom
import { render, screen, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('next-intl', async () => (await import('@/test/realCatalogTranslations')).realCatalogIntlMock(
  (await import('@/i18n/messages/en.json')).default as Record<string, unknown>,
));

const api = vi.hoisted(() => ({ charges: vi.fn() }));
vi.mock('@/lib/apiBalanceClient', () => ({ apiBalanceApi: api }));

import { ApiChargeLines } from './ApiChargeLines';

describe('ApiChargeLines', () => {
  beforeEach(() => { api.charges.mockReset(); });

  it('lists each charged call with its model, vendor cost and fee lines', async () => {
    api.charges.mockResolvedValue({
      page: 1, limit: 25, total: 1,
      charges: [{
        id: 'c1', createdAt: '2026-12-01T10:00:00Z', model: 'openai/gpt-5-mini', promptTokens: 1200, completionTokens: 300, billedCostCents: 2,
        lines: [
          { wallet: 'api_usd', reason: 'tokens', amountCents: 2.11 },
          { wallet: 'api_usd', reason: 'request_fee', amountCents: 1 },
        ],
      }],
    });
    render(<ApiChargeLines />);
    await waitFor(() => expect(screen.getByText('openai/gpt-5-mini')).toBeTruthy());
    expect(screen.getByText(/Request fee: .* \(API balance\)/)).toBeTruthy();
    expect(screen.getByText(/Tokens: .* \(API balance\)/)).toBeTruthy();
  });

  it('renders nothing when no call has been charged', async () => {
    api.charges.mockResolvedValue({ page: 1, limit: 25, total: 0, charges: [] });
    const { container } = render(<ApiChargeLines />);
    await waitFor(() => expect(api.charges).toHaveBeenCalled());
    expect(container.textContent).toBe('');
  });

  it('reports a failed read as an alert', async () => {
    api.charges.mockRejectedValue(new Error('nope'));
    render(<ApiChargeLines />);
    await waitFor(() => expect(screen.getByRole('alert').textContent).toBe('nope'));
  });
});
