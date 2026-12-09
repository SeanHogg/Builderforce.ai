// @vitest-environment jsdom
import { createElement } from 'react';
import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';

vi.mock('next-intl', async () => (await import('@/test/realCatalogTranslations')).realCatalogIntlMock(
  (await import('@/i18n/messages/en.json')).default as Record<string, unknown>,
));
vi.mock('@/lib/useLlmModels', () => ({
  useLlmModels: () => ({
    models: ['openai/gpt-5', 'anthropic/claude-sonnet-4.5'], codingModels: [], tenantModels: [], byoModels: [],
    canUsePremiumModels: false, premiumModels: [],
  }),
}));
// The themed popover Select is replaced by a native select so the options are queryable.
vi.mock('@/components/Select', async () => {
  const { createElement: h } = await import('react');
  return { Select: ({ value, onChange, children }: { value: string; onChange: (e: { target: { value: string } }) => void; children: unknown }) => h('select', { 'aria-label': 'model', value, onChange }, children as never) };
});

import { AgentModelField } from './AgentModelField';

const renderField = (value: unknown) => {
  const onChange = vi.fn();
  render(createElement(AgentModelField, { value, onChange }));
  return { onChange, select: screen.getByLabelText('model') as HTMLSelectElement };
};

describe('the agent inspector model picker', () => {
  it("regression: 'auto', 'Auto' and no model all select the workspace default option", () => {
    for (const value of ['auto', ' Auto ', undefined, '']) {
      const { select } = renderField(value);
      expect(select.value).toBe('');
      expect(select.options[select.selectedIndex].textContent).toBe('Workspace default');
      document.body.innerHTML = '';
    }
  });

  it("choosing the default stores 'auto'", () => {
    const { onChange, select } = renderField('openai/gpt-5');
    fireEvent.change(select, { target: { value: '' } });
    expect(onChange).toHaveBeenCalledWith('auto');
  });

  it('regression: the options come from the catalog and no hard-coded gpt-4o is offered', () => {
    const { select } = renderField('auto');
    const values = Array.from(select.options).map((option) => option.value);
    expect(values).toEqual(expect.arrayContaining(['', 'openai/gpt-5', 'anthropic/claude-sonnet-4.5']));
    expect(values).not.toContain('gpt-4o');
  });

  it('a saved model that is no longer in the catalog still renders and stays selected', () => {
    const { select } = renderField('retired/model-x');
    expect(select.value).toBe('retired/model-x');
  });

  it("picking a model calls onChange with its id", () => {
    const { onChange, select } = renderField('auto');
    fireEvent.change(select, { target: { value: 'anthropic/claude-sonnet-4.5' } });
    expect(onChange).toHaveBeenCalledWith('anthropic/claude-sonnet-4.5');
  });
});
