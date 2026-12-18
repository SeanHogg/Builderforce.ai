import { fireEvent, render, screen } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { SyncConflict } from '@builderforce/local-first';
import { CanvasBrainLauncher } from './CanvasBrainLauncher';
import { CanvasTestValues } from '../testing/CanvasTestValues';

vi.mock('next-intl', async () => (await import('@/test/realCatalogTranslations')).realCatalogIntlMock(
  (await import('@/i18n/messages/en.json')).default as Record<string, unknown>,
));
vi.mock('@seanhogg/builderforce-brain-ui', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@seanhogg/builderforce-brain-ui')>()),
  SurfaceLauncher: ({ label, onOpen, dataAttrs }: { label: string; onOpen: () => void; dataAttrs?: Record<string, string> }) => (
    <button type="button" aria-label={label} onClick={onOpen} {...dataAttrs}>{label}</button>
  ),
}));
const reads = vi.fn<(boardId: string, enabled: boolean) => void>();
let open: SyncConflict[] = [];
vi.mock('@/components/canvas/useBoardConflicts', () => ({
  useBoardConflicts: (boardId: string, enabled: boolean) => { reads(boardId, enabled); return { conflicts: enabled ? open : [], resolve: async () => undefined }; },
}));

const waiting = (id: string): SyncConflict => ({ id, clientEntityId: id, entityType: 'canvas-object', reason: 'same_object_edited', createdAt: 't' } as SyncConflict);
/** The launcher reads all of it from context: the board 'b1', the dock on the right, no turn running, no unread replies. */
function Launcher({ presenting, brainDockDrawn, leavePresent = vi.fn(), updateBrainDock = vi.fn() }: { presenting: boolean; brainDockDrawn: boolean; leavePresent?: () => void; updateBrainDock?: () => void }) {
  return (
    <CanvasTestValues
      session={{ sessionId: 'b1' }}
      boardState={{ presentMode: presenting, setPresentMode: leavePresent, surfaceDef: { brainIsSurface: false }, thinking: false } as never}
      sessionState={{ brainDock: { open: brainDockDrawn, side: 'right' } } as never}
      runtime={{ updateBrainDock } as never}
      actions={{ brain: { brainPlacement: 'docked', brainNode: null, brainUnreadReplies: 0 } } as never}
      chat={{ brainDockDrawn } as never}
    ><CanvasBrainLauncher /></CanvasTestValues>
  );
}

describe('the Brain launcher\'s decision badge', () => {
  beforeEach(() => { reads.mockClear(); open = [waiting('a')]; });

  it('regression: announces a waiting decision while presenting, and opening it keeps the presentation', () => {
    const updateBrainDock = vi.fn();
    const leavePresent = vi.fn();
    render(<Launcher presenting brainDockDrawn={false} leavePresent={leavePresent} updateBrainDock={updateBrainDock} />);
    const launcher = screen.getByTestId('canvas-brain-launcher');
    expect(launcher).toHaveAttribute('data-state', 'conflicts');
    fireEvent.click(launcher);
    expect(leavePresent).not.toHaveBeenCalled();
    expect(updateBrainDock).toHaveBeenCalledWith({ open: true, mode: 'docked' });
  });

  it('regression: presenting never hides the Brain launcher, and clicking it opens the Brain without leaving the presentation', () => {
    open = [];
    const updateBrainDock = vi.fn();
    const leavePresent = vi.fn();
    render(<Launcher presenting brainDockDrawn={false} leavePresent={leavePresent} updateBrainDock={updateBrainDock} />);
    const launcher = screen.getByTestId('canvas-brain-launcher');
    expect(launcher).toHaveAttribute('data-state', 'idle');
    fireEvent.click(launcher);
    expect(updateBrainDock).toHaveBeenCalledWith({ open: true });
    expect(leavePresent).not.toHaveBeenCalled();
  });

  it('regression: the launcher is offered only while the dock is shut, read from context (AE-G089)', () => {
    open = [];
    const shut = render(<Launcher presenting={false} brainDockDrawn={false} />);
    expect(shut.getByTestId('canvas-brain-launcher')).toHaveAttribute('data-state', 'idle');
    shut.unmount();
    const drawn = render(<Launcher presenting={false} brainDockDrawn />);
    expect(drawn.container).toBeEmptyDOMElement();
  });

  it('does not read the store where a Brain surface is drawn (that surface is the one reader)', () => {
    const { container } = render(<Launcher presenting={false} brainDockDrawn />);
    expect(container).toBeEmptyDOMElement();
    expect(reads.mock.calls.every(([, enabled]) => enabled === false)).toBe(true);
  });
});
