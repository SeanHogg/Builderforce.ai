// @vitest-environment jsdom
/** regression: the header's Brain button is the one way to the chat, and says what happened in it while it was shut. */
import { fireEvent, render, screen } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { CanvasTestValues } from '../testing/CanvasTestValues';
import { CanvasHeaderBrain } from './CanvasHeaderBrain';

vi.mock('next-intl', async () => (await import('@/test/realCatalogTranslations')).realCatalogIntlMock(
  (await import('@/i18n/messages/en.json')).default as Record<string, unknown>,
));
const seen = vi.hoisted(() => ({ waiting: 0, reads: vi.fn() }));
vi.mock('@/components/canvas/useBoardConflicts', () => ({
  useBoardConflicts: (boardId: string, enabled: boolean) => {
    seen.reads(boardId, enabled);
    return { conflicts: enabled ? Array.from({ length: seen.waiting }, (_, id) => ({ id })) : [], resolve: async () => undefined };
  },
}));

function show({ drawn = false, unread = 0, thinking = false, presenting = false, isSurface = false }: { drawn?: boolean; unread?: number; thinking?: boolean; presenting?: boolean; isSurface?: boolean } = {}) {
  const calls = { updateBrainDock: vi.fn(), setSurface: vi.fn(), setPresentMode: vi.fn() };
  render(
    <CanvasTestValues
      session={{ sessionId: 'b1' }}
      boardState={{ presentMode: presenting, setPresentMode: calls.setPresentMode, surfaceDef: { brainIsSurface: isSurface }, setSurface: calls.setSurface, thinking } as never}
      runtime={{ updateBrainDock: calls.updateBrainDock } as never}
      actions={{ brain: { brainUnreadReplies: unread } } as never}
      chat={{ brainDockDrawn: drawn } as never}
    ><CanvasHeaderBrain /></CanvasTestValues>,
  );
  const button = screen.getByTestId('agent-world-brain');
  return { button, count: () => button.querySelector('.aw-needs__count'), ...calls };
}

beforeEach(() => { seen.waiting = 0; seen.reads.mockClear(); });

describe('regression: one Brain control', () => {
  it('regression: shut, its press opens the chat; open, it closes it', () => {
    const shut = show();
    expect(shut.button).toHaveAttribute('aria-pressed', 'false');
    fireEvent.click(shut.button);
    expect(shut.updateBrainDock).toHaveBeenCalledWith({ open: true });
  });

  it('regression: open, it is pressed, closes the chat, counts nothing and leaves the conflicts to the card in the chat', () => {
    seen.waiting = 2;
    const open = show({ drawn: true, unread: 3, thinking: true });
    expect(open.button).toHaveAttribute('aria-pressed', 'true');
    expect(open.count()).toBeNull();
    expect(open.button).not.toHaveAttribute('data-working');
    expect(seen.reads.mock.calls.every(([, enabled]) => enabled === false)).toBe(true);
    fireEvent.click(open.button);
    expect(open.updateBrainDock).toHaveBeenCalledWith({ open: false });
  });

  it('regression: a waiting decision wins over unread replies, also while presenting, and opening keeps the presentation', () => {
    seen.waiting = 1;
    const { button, count, updateBrainDock, setPresentMode } = show({ unread: 3, presenting: true });
    expect(count()).toHaveTextContent('1');
    expect(count()).toHaveAttribute('data-tone', 'needs');
    expect(button).toHaveAccessibleName(/1 edit needs your decision/);
    fireEvent.click(button);
    expect(updateBrainDock).toHaveBeenCalledWith({ open: true });
    expect(setPresentMode).not.toHaveBeenCalled();
  });

  it('regression: unread replies are counted, and a running turn shows', () => {
    const { button, count } = show({ unread: 3, thinking: true });
    expect(count()).toHaveTextContent('3');
    expect(count()).toHaveAttribute('data-tone', 'unread');
    expect(button).toHaveAccessibleName(/3 replies from Brain/);
    expect(button).toHaveAttribute('data-working');
  });

  it('regression: on a surface that is the conversation, putting the chat away shows the World', () => {
    const { button, setSurface, updateBrainDock } = show({ isSurface: true });
    expect(button).toHaveAttribute('aria-pressed', 'true');
    fireEvent.click(button);
    expect(setSurface).toHaveBeenCalledWith('room');
    expect(updateBrainDock).not.toHaveBeenCalled();
  });
});
