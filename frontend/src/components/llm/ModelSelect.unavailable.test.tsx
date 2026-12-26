/** A workspace model no engine can serve: listed, disabled, with the reason in the person's language. */
import { fireEvent, render, renderHook, screen } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import de from '@/i18n/messages/de.json';
import en from '@/i18n/messages/en.json';
import es from '@/i18n/messages/es.json';
import fr from '@/i18n/messages/fr.json';
import zh from '@/i18n/messages/zh.json';
import { realCatalogTranslator } from '@/test/realCatalogTranslations';

const intl = vi.hoisted(() => ({ useTranslations: null as unknown as (ns?: string) => unknown }));
vi.mock('next-intl', async (importOriginal) => ({
  ...(await importOriginal<typeof import('next-intl')>()),
  useTranslations: (ns?: string) => intl.useTranslations(ns),
}));

const MODELS = vi.hoisted(() => [
  { id: '1', ref: 'tenant_model:old', name: 'Old bot', unavailableReason: 'architecture_unsupported' },
  { id: '2', ref: 'tenant_model:bot', name: 'Bot', unavailableReason: null },
  { id: '3', ref: 'tenant_model:cached', name: 'Cached bot' },
]);
vi.mock('@/lib/builderforceApi', () => ({
  llmApi: { models: vi.fn(async () => ({ configured: true, models: [] })) },
  tenantModelApi: { list: vi.fn(async () => ({ models: MODELS })) },
}));
vi.mock('@/lib/auth', () => ({ getStoredTenantToken: () => 'token' }));
vi.mock('@/lib/modelCatalog', () => ({ getPremiumModelCatalog: vi.fn(async () => []), formatPricePerMillion: String }));

import { invalidateLlmModels, useChatModelOptions, useLlmModels } from '@/lib/useLlmModels';
import { ModelSelect } from './ModelSelect';

const CATALOGS = { en, de, es, fr, zh };
beforeEach(() => {
  invalidateLlmModels();
  intl.useTranslations = realCatalogTranslator(en as Record<string, unknown>) as never;
});

/** The list loads on mount; its rows are read once the first is there. */
async function openList(value = '', onChange = vi.fn()) {
  render(<ModelSelect value={value} onChange={onChange} preserveValue={value} />);
  await vi.waitFor(async () => {
    const { result } = renderHook(() => useLlmModels());
    await vi.waitFor(() => expect(result.current.tenantModels).toHaveLength(3));
  });
  const trigger = screen.getByRole('combobox');
  return { trigger, onChange, open: () => fireEvent.click(trigger) };
}

describe('ModelSelect: a model no engine can serve', () => {
  it.each(Object.entries(CATALOGS))('regression: %s names the reason beside the disabled model', async (_locale, messages) => {
    const reason = messages.chatInput.localReasonArchitecture;
    expect(reason).toBeTruthy();
    intl.useTranslations = realCatalogTranslator(messages as Record<string, unknown>) as never;
    const { onChange, open } = await openList();
    open();
    const row = await screen.findByRole('option', { name: `Old bot · ${reason}` });
    expect(row.getAttribute('aria-disabled')).toBe('true');
    fireEvent.click(row);
    expect(onChange).not.toHaveBeenCalled();
  });

  it('a served model, and one from a list cached before the field existed, stay selectable', async () => {
    const { onChange, open } = await openList();
    for (const [name, ref] of [['Bot', 'tenant_model:bot'], ['Cached bot', 'tenant_model:cached']] as const) {
      open();
      fireEvent.click(await screen.findByRole('option', { name }));
      expect(onChange).toHaveBeenLastCalledWith(ref);
    }
  });

  it('regression: the chat composer menu is handed the same reason, and none for the others', async () => {
    const { result } = renderHook(() => useChatModelOptions());
    await vi.waitFor(() => expect(result.current.options.configured).toEqual([
      { id: 'tenant_model:old', label: 'Old bot', unavailable: en.chatInput.localReasonArchitecture },
      { id: 'tenant_model:bot', label: 'Bot' },
      { id: 'tenant_model:cached', label: 'Cached bot' },
    ]));
  });

  it('a refused model saved earlier still shows as the current one', async () => {
    const { trigger } = await openList('tenant_model:old');
    expect(trigger.textContent).toContain('Old bot');
  });
});
