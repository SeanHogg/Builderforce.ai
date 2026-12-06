// @vitest-environment jsdom
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';

vi.mock('next-intl', async () => (await import('@/test/realCatalogTranslations')).realCatalogIntlMock(
  (await import('@/i18n/messages/en.json')).default as Record<string, unknown>,
));
vi.mock('@/lib/useLlmModels', () => ({ useLlmModels: () => ({ models: ['openai/gpt-5', 'anthropic/claude-sonnet-4.5'] }) }));

import { TenantApiKeyEditor } from './TenantApiKeyEditor';

const baseProps = { initialName: 'prod', initialAllowedOrigins: null, onCancel: vi.fn() };

describe('TenantApiKeyEditor router fields', () => {
  it('sends the new baseline, budget and rpm when they change', async () => {
    const onSave = vi.fn().mockResolvedValue(undefined);
    render(<TenantApiKeyEditor {...baseProps} initialRouter={{ defaultBaseline: null, monthlyBudgetCents: null, rpm: null }} onSave={onSave} />);
    fireEvent.change(screen.getByLabelText(/default baseline/i), { target: { value: 'openai/gpt-5' } });
    fireEvent.change(screen.getByLabelText(/monthly budget/i), { target: { value: '25' } });
    fireEvent.change(screen.getByLabelText(/requests per minute/i), { target: { value: '60' } });
    fireEvent.click(screen.getByRole('button', { name: /save changes/i }));
    await waitFor(() => expect(onSave).toHaveBeenCalledTimes(1));
    expect(onSave).toHaveBeenCalledWith({ defaultBaseline: 'openai/gpt-5', monthlyBudgetCents: 2500, rpm: 60 });
  });

  it('regression: changing only the name leaves the router columns out of the patch', async () => {
    const onSave = vi.fn().mockResolvedValue(undefined);
    render(<TenantApiKeyEditor {...baseProps} initialRouter={{ defaultBaseline: 'openai/gpt-5', monthlyBudgetCents: 2500, rpm: 60 }} onSave={onSave} />);
    fireEvent.change(screen.getByDisplayValue('prod'), { target: { value: 'prod-2' } });
    fireEvent.click(screen.getByRole('button', { name: /save changes/i }));
    await waitFor(() => expect(onSave).toHaveBeenCalledWith({ name: 'prod-2' }));
  });

  it('blocks saving a budget that is not an amount', () => {
    const onSave = vi.fn();
    render(<TenantApiKeyEditor {...baseProps} initialRouter={{}} onSave={onSave} />);
    fireEvent.change(screen.getByLabelText(/monthly budget/i), { target: { value: 'lots' } });
    expect((screen.getByRole('button', { name: /save changes/i }) as HTMLButtonElement).disabled).toBe(true);
  });

  it('shows no router fields when the caller does not manage them', () => {
    render(<TenantApiKeyEditor {...baseProps} onSave={vi.fn()} />);
    expect(screen.queryByLabelText(/default baseline/i)).toBeNull();
  });
});
