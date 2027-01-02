import { fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { BrainMessage } from '@seanhogg/builderforce-brain-embedded';
import { BRAIN_DOCK_STORAGE_KEY, brainDockReservedWidth, readBrainDockPreferences } from './brainDockPreferences';
import { BrainObjectBody } from './bodies/BrainObjectBody';
import { BrainSurfaceProvider } from './brainSurfaceContext';
import { useCanvasPromptPlacement } from './chrome/useCanvasPromptPlacement';
import { CanvasBrainDockHost } from './stage/CanvasBrainDockHost';
import { CanvasHeaderBrain } from './chrome/CanvasHeaderBrain';
import { CanvasTestValues } from './testing/CanvasTestValues';

/**
 * The conversation is docked, always. A browser that stored one of the retired placements (inside the Brain Object, or floating
 * over the board) must open on the same conversation in the dock, not on a board with no conversation anywhere.
 */

vi.mock('next-intl', async () => (await import('@/test/realCatalogTranslations')).realCatalogIntlMock(
  (await import('@/i18n/messages/en.json')).default as Record<string, unknown>,
));
vi.mock('@/components/canvas/useBoardConflicts', () => ({ useBoardConflicts: () => ({ conflicts: [], resolve: async () => undefined }) }));

const messages: BrainMessage[] = [
  { id: 1, seq: 1, role: 'user', content: 'Plan the launch', metadata: null, createdAt: '2026-12-01T00:00:00.000Z' },
  { id: 2, seq: 2, role: 'assistant', content: 'The launch plan is ready.', metadata: null, createdAt: '2026-12-01T00:00:01.000Z' },
];
const conversation = {
  messages, trace: [], running: false, node: null, nodes: [], edges: [], showExecutionSteps: false, onShowExecutionStepsChange: vi.fn(),
};

const store = (value: Record<string, unknown>) => window.localStorage.setItem(BRAIN_DOCK_STORAGE_KEY, JSON.stringify(value));

/** The Brain region as the canvas draws it from what the browser stored. */
function StoredBrain({ updateBrainDock = vi.fn() }: { updateBrainDock?: (patch: object) => void }) {
  const brainDock = readBrainDockPreferences();
  const { brainDockDrawn, placement, inBrainPanel } = useCanvasPromptPlacement({
    hostOwnsSurface: false, brainIsSurface: false,
    brainSurfaceOpen: brainDock.open, openBrainDock: vi.fn(),
  });
  return (
    <CanvasTestValues
      session={{ sessionId: 'b1' }}
      boardState={{ surfaceDef: { brainIsSurface: false }, thinking: false } as never}
      sessionState={{ brainDock } as never}
      runtime={{ updateBrainDock } as never}
      actions={{ brain: { brainUnreadReplies: 0 }, files: { openHistory: vi.fn() } } as never}
      chat={{ brainDockDrawn, effectivePromptPlacement: placement, promptInBrainPanel: inBrainPanel, composer: <textarea data-testid="composer" />, conversation } as never}
    ><CanvasBrainDockHost /><CanvasHeaderBrain /></CanvasTestValues>
  );
}

afterEach(() => { window.localStorage.clear(); });

describe('regression: the Brain is always docked', () => {
  it.each(['inline', 'floating'])('regression: a stored "%s" placement opens docked, with its conversation and the person\'s own side and width', (mode) => {
    store({ mode, side: 'right', size: 'expanded', width: 400, open: true });
    expect(readBrainDockPreferences()).toEqual({ side: 'right', size: 'expanded', width: 400, open: true });
    expect(brainDockReservedWidth(readBrainDockPreferences())).toBe(400);

    render(<StoredBrain />);
    expect(screen.getByRole('complementary', { name: 'Brain chat' })).toHaveAttribute('data-side', 'right');
    expect(screen.getByRole('complementary', { name: 'Brain chat' })).toContainElement(screen.getByTestId('composer'));
    expect(screen.getAllByRole('log', { name: 'Brain chat history' })).toHaveLength(1);
    expect(screen.getByText('Plan the launch')).toBeInTheDocument();
    expect(screen.getByText('The launch plan is ready.')).toBeInTheDocument();
  });

  it.each(['inline', 'floating'])('regression: a stored "%s" Brain that was closed stays closed and has a way back', (mode) => {
    store({ mode, open: false });
    const updateBrainDock = vi.fn();
    render(<StoredBrain updateBrainDock={updateBrainDock} />);
    expect(screen.queryByRole('complementary', { name: 'Brain chat' })).toBeNull();
    expect(screen.queryByTestId('composer')).toBeNull();
    fireEvent.click(screen.getByTestId('agent-world-brain'));
    expect(updateBrainDock).toHaveBeenCalledWith({ open: true });
  });

  it('regression: the Brain Object never draws the conversation — a mark while the dock is open, a preview that opens it while shut', () => {
    const onOpen = vi.fn();
    const object = (open: boolean) => (
      <BrainSurfaceProvider value={{ open, canOpen: true, unreadReplies: 0, onOpen } as never}>
        <BrainObjectBody id="brain" data={{ kind: 'chat', title: 'Brain', messages } as never} />
      </BrainSurfaceProvider>
    );
    const view = render(object(true));
    expect(screen.queryByRole('log')).toBeNull();
    expect(screen.queryByText('The launch plan is ready.')).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Open Brain chat' }));

    view.rerender(object(false));
    expect(screen.queryByRole('log')).toBeNull();
    expect(screen.getByText('The launch plan is ready.')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Open Brain chat' }));
    expect(onOpen.mock.calls).toEqual([['brain'], ['brain']]);
  });
});
