import { fireEvent, render, screen, within } from '@testing-library/react';
import { afterAll, describe, expect, it, vi } from 'vitest';
import type { ModelIdentityContext } from '@seanhogg/builderforce-brain-ui';
import { ChatInput, type ChatModelOptions } from './ChatInput';

vi.mock('next/navigation', () => ({ useRouter: () => ({ push: vi.fn() }) }));

// Opening the menu starts a lazy model-store import. Let it finish before Vitest tears down the DOM.
afterAll(async () => { await vi.dynamicImportSettled(); });

/** A tenant entitled to pick a model — the only viewer shown upstream model ids. */
const CHOOSER: ModelIdentityContext = { product: 'pro', canChoose: true };

const options: ChatModelOptions = {
  configured: [{ id: 'tenant_model:reviewer', label: 'Review specialist' }],
  byo: [{ id: 'direct/kimi-code/kimi-k2.5', vendor: 'Kimi Code' }],
  free: ['free/qwen'],
  plan: ['free/qwen', 'plan/sonnet'],
  paid: [{ id: 'openrouter/paid-opus', cost: '$15.00 input / $75.00 output per 1M tokens + $0.01/request' }],
};

/** The composer under test. Labels come back as keys (global next-intl mock), so
 *  every assertion here is on DATA — model ids — not on translated copy. */
function renderComposer(props: Partial<React.ComponentProps<typeof ChatInput>> = {}) {
  const onModelSelectionChange = vi.fn();
  render(
    <ChatInput
      value=""
      onChange={() => {}}
      onSubmit={() => {}}
      modelSelection={{ mode: 'auto' }}
      modelOptions={options}
      modelIdentity={CHOOSER}
      // A surface that omits `signedIn` is signed out and is offered no Builderforce pool (account states).
      signedIn
      onModelSelectionChange={onModelSelectionChange}
      {...props}
    />,
  );
  return { onModelSelectionChange };
}

/** The `/` control — the only place the composer offers model choice. */
const trigger = () => screen.getByRole('button', { name: /chatInput\.options/ });

/** Opens the menu, then the model list under BuilderForce's row. */
const openModelList = () => {
  fireEvent.click(trigger());
  fireEvent.click(screen.getByRole('button', { name: /chatInput\.agentsModel/, expanded: false }));
};

describe('ChatInput `/` options menu', () => {
  it('keeps the diagnostic report available from Actions in a read-only chat', async () => {
    const getDiagnostics = vi.fn(() => 'chat diagnostics');
    renderComposer({ disabled: true, getDiagnostics });
    fireEvent.click(trigger());
    fireEvent.click(screen.getByRole('button', { name: /copyDiagnostics$/ }));
    await vi.waitFor(() => expect(getDiagnostics).toHaveBeenCalledOnce());
  });

  it('accepts a batch of original files instead of making the user trim or convert them', async () => {
    const onAttach = vi.fn().mockResolvedValue(undefined);
    renderComposer({ onAttach });
    const input = document.querySelector<HTMLInputElement>('input[type="file"]');
    expect(input?.multiple).toBe(true);

    const files = [
      new File(['report'], 'report.pdf', { type: 'application/pdf' }),
      new File(['data'], 'data.csv', { type: 'text/csv' }),
    ];
    fireEvent.change(input!, { target: { files } });

    await vi.waitFor(() => expect(onAttach).toHaveBeenCalledTimes(2));
    expect(onAttach).toHaveBeenNthCalledWith(1, files[0]);
    expect(onAttach).toHaveBeenNthCalledWith(2, files[1]);
  });

  it('is the only model affordance in the composer, and names the model in use on its trigger', () => {
    renderComposer({ modelSelection: { mode: 'model', model: 'plan/sonnet' } });

    expect(trigger()).toHaveTextContent('plan/sonnet');
    // No second "which model" chip beside it.
    expect(screen.getAllByRole('button', { name: /plan\/sonnet/ })).toHaveLength(1);
  });

  it('reports what auto actually resolved to for a tenant who may pin', () => {
    renderComposer({ modelSelection: { mode: 'auto' }, effectiveModel: 'free/qwen' });
    expect(trigger()).toHaveTextContent('free/qwen');
  });

  it('names the PRODUCT — never the upstream model — for a routed free tenant', () => {
    // The reported bug: the free/anonymous composer announced "minimaxai/minimax-m3"
    // beside a locked menu. A routed plan runs "Builderforce Free", full stop.
    renderComposer({
      modelSelection: { mode: 'auto' },
      effectiveModel: 'minimaxai/minimax-m3',
      modelIdentity: { product: 'free', canChoose: false },
    });
    expect(trigger()).toHaveTextContent('Builderforce Free');
    expect(trigger()).not.toHaveTextContent('minimax');
  });

  it('names the paid product when a paying tenant has pinned nothing', () => {
    renderComposer({ modelSelection: { mode: 'auto' } });
    expect(trigger()).toHaveTextContent('Builderforce PRO');
  });

  it('switches the model from the panel', () => {
    const { onModelSelectionChange } = renderComposer();

    openModelList();
    const list = screen.getByRole('listbox');
    fireEvent.change(screen.getByRole('textbox', { name: /searchModels/ }), { target: { value: 'k2.5' } });
    fireEvent.click(within(list).getByText('direct/kimi-code/kimi-k2.5'));

    expect(onModelSelectionChange).toHaveBeenCalledWith({ mode: 'model', model: 'direct/kimi-code/kimi-k2.5' });
    // Choosing closes the menu — the composer goes back to being a composer.
    expect(screen.queryByRole('listbox')).toBeNull();
  });

  it('filters by funding category', () => {
    renderComposer();

    openModelList();
    fireEvent.click(screen.getByRole('button', { name: /categoryByo/ }));
    const list = screen.getByRole('listbox');
    expect(within(list).getByText('direct/kimi-code/kimi-k2.5')).toBeTruthy();
    expect(within(list).queryByText('free/qwen')).toBeNull();
  });

  it('says why instead of offering a dead list when the tenant may not pin a model', () => {
    renderComposer({ modelIdentity: { product: 'free', canChoose: false } });

    openModelList();
    // The Agents tab shows a viewer who may not pin the short list and says why the pool is locked: a
    // disabled row, no search box and no funding filters (a dead, searchable list is never offered).
    expect(screen.queryByRole('textbox', { name: /searchModels/ })).toBeNull();
    expect(screen.queryByRole('button', { name: /categoryByo/ })).toBeNull();
    const locked = screen.getAllByRole('option').filter((row) => row.getAttribute('aria-disabled') === 'true');
    expect(locked.length).toBeGreaterThan(0);
  });

  it('regression: with no session (the Brain panel) the list is BuilderForce alone: no Flow switch, no column and no empty agent section', () => {
    renderComposer();

    fireEvent.click(trigger());
    expect(screen.getByText('chatInput.agentsBuilderForce')).toBeTruthy();
    expect(screen.queryByText('chatInput.agentsManual')).toBeNull();
    expect(screen.queryByText('chatInput.agentsLeads')).toBeNull();
    expect(screen.queryByText('chatInput.agentsHelps')).toBeNull();
  });

  it('still carries run shaping — effort and thinking — alongside the model', () => {
    const onEffortChange = vi.fn();
    renderComposer({ effort: 'balanced', onEffortChange, thinking: false, onThinkingChange: vi.fn() });

    fireEvent.click(trigger());
    // Run shaping sits on its own tab of the options dialog.
    fireEvent.click(screen.getByRole('tab', { name: /chatInput\.effort$/ }));
    fireEvent.click(screen.getByRole('radio', { name: /effort_thorough/ }));
    expect(onEffortChange).toHaveBeenCalledWith('thorough');
    expect(screen.getByRole('checkbox', { name: /chatInput\.thinking/ })).toBeTruthy();
  });
});
