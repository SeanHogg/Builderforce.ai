// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';

vi.mock('next-intl', async () => (await import('@/test/realCatalogTranslations'))
  .realCatalogIntlMock((await import('@/i18n/messages/en.json')).default as Record<string, unknown>));

const { CanvasTestValues } = await import('../testing/CanvasTestValues');
const { CanvasHistoryPanel } = await import('./CanvasHistoryPanel');
const { CanvasChangeSetPanel, CanvasMergePanel } = await import('./CanvasReviewPanels');

afterEach(cleanup);

describe('the stage panels read their own context and take no props', () => {
  it('regression: the history panel opens from the session panels slice and creates a checkpoint through the files actions', () => {
    const createCheckpoint = vi.fn();
    const values = (historyOpen: boolean) => ({
      sessionState: { historyOpen, setHistoryOpen: vi.fn(), history: [], localCheckpoints: [], checkpointName: 'Before the pitch', setCheckpointName: vi.fn() } as never,
      actions: { files: { createCheckpoint, restoreRevision: vi.fn(), restoreLocalCheckpoint: vi.fn() } } as never,
    });
    const closed = render(<CanvasTestValues {...values(false)}><CanvasHistoryPanel /></CanvasTestValues>);
    expect(closed.container).toBeEmptyDOMElement();
    cleanup();
    const { container } = render(<CanvasTestValues {...values(true)}><CanvasHistoryPanel /></CanvasTestValues>);
    fireEvent.submit(container.querySelector('form')!);
    expect(createCheckpoint).toHaveBeenCalledTimes(1);
  });

  it('regression: the change-set panel applies what the session accepted through the turns actions', () => {
    const applyProposedChanges = vi.fn();
    const rejectProposedChanges = vi.fn();
    render(
      <CanvasTestValues
        sessionState={{ proposedChanges: [{ id: 'c1', label: 'Add a card', type: 'object.add' }], acceptedProposalIds: new Set(['c1']), setAcceptedProposalIds: vi.fn() } as never}
        actions={{ turns: { applyProposedChanges, rejectProposedChanges, applyAndEnableAutoApply: vi.fn() } } as never}
      ><CanvasChangeSetPanel /></CanvasTestValues>,
    );
    expect(screen.getByText('Add a card')).toBeInTheDocument();
    const buttons = screen.getAllByRole('button');
    fireEvent.click(buttons[buttons.length - 1]!);
    expect(applyProposedChanges).toHaveBeenCalledTimes(1);
    fireEvent.click(buttons[0]!);
    expect(rejectProposedChanges).toHaveBeenCalledTimes(1);
  });

  it('regression: the merge panel reads the review from the board and applies it through the intake actions', () => {
    const applyMerge = vi.fn();
    const setMergeReview = vi.fn();
    render(
      <CanvasTestValues boardState={{ mergeReview: { items: [] }, setMergeReview } as never} actions={{ intake: { applyMerge } } as never}><CanvasMergePanel /></CanvasTestValues>,
    );
    const buttons = screen.getAllByRole('button');
    fireEvent.click(buttons[buttons.length - 1]!);
    expect(applyMerge).toHaveBeenCalledTimes(1);
    fireEvent.click(buttons[0]!);
    expect(setMergeReview).toHaveBeenCalledWith(null);
  });
});
