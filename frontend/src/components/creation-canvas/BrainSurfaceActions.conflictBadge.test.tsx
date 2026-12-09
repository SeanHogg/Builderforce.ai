import { fireEvent, render, screen } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { SyncConflict } from '@builderforce/local-first';
import { BrainSurfaceActions } from './BrainSurfaceActions';
import { BrainSurfaceViewProvider } from './brainSurfaceView';

vi.mock('next-intl', async () => (await import('@/test/realCatalogTranslations')).realCatalogIntlMock(
  (await import('@/i18n/messages/en.json')).default as Record<string, unknown>,
));
vi.mock('./BrainSurfaceMenu', () => ({ BrainSurfaceMenu: () => null }));
vi.mock('./canvasDiagnosticsContext', () => ({ CopyCanvasDiagnosticsButton: () => null }));

const readers = vi.fn<(boardId: string, enabled: boolean) => void>();
let open: SyncConflict[] = [];
vi.mock('@/components/canvas/useBoardConflicts', () => ({
  useBoardConflicts: (boardId: string, enabled: boolean) => {
    readers(boardId, enabled);
    return { conflicts: enabled ? open : [], resolve: async () => undefined };
  },
}));

const conflict = (id: string): SyncConflict => ({
  id, clientEntityId: id, entityType: 'canvas-object', reason: 'same_object_edited', createdAt: '2026-12-08T10:00:00.000Z',
} as SyncConflict);

const actions = (boardId?: string) => render(
  <BrainSurfaceViewProvider boardId={boardId}>
    <BrainSurfaceActions mode="docked" showExecutionSteps={false} onShowExecutionStepsChange={() => undefined} />
  </BrainSurfaceViewProvider>,
);

describe('the Brain surface\'s Chat-view toggle', () => {
  beforeEach(() => { readers.mockClear(); open = [conflict('a'), conflict('b')]; });

  it('regression: carries the count of waiting conflicts while Context hides the card, and none while the chat shows it', () => {
    actions('board-1');
    // The chat view shows the card itself: no badge.
    expect(screen.queryByTestId('brain-chat-conflict-badge')).toBeNull();
    fireEvent.click(screen.getByTestId('brain-view-toggle'));
    expect(screen.getByTestId('brain-chat-conflict-badge')).toHaveTextContent('2');
    expect(screen.getByTestId('brain-view-toggle')).toHaveAttribute('aria-label', 'Back to the chat: 2 edits need your decision');
    fireEvent.click(screen.getByTestId('brain-view-toggle'));
    expect(screen.queryByTestId('brain-chat-conflict-badge')).toBeNull();
  });

  it('is plain "Context" with no badge when nothing waits', () => {
    open = [];
    actions('board-1');
    fireEvent.click(screen.getByTestId('brain-view-toggle'));
    expect(screen.queryByTestId('brain-chat-conflict-badge')).toBeNull();
    expect(screen.getByTestId('brain-view-toggle')).toHaveAttribute('aria-label', 'Context');
  });

  it('reads the board\'s conflicts ONCE per surface (the provider), and not at all for a placement with no board', () => {
    actions('board-1');
    expect(new Set(readers.mock.calls.map((call) => JSON.stringify(call)))).toEqual(new Set([JSON.stringify(['board-1', true])]));
    readers.mockClear();
    actions();
    expect(readers.mock.calls.every(([, enabled]) => enabled === false)).toBe(true);
  });
});
