// @vitest-environment jsdom
import { describe, expect, it, vi } from 'vitest';
import { render, waitFor } from '@testing-library/react';
import type { BrainActionHandlers } from '../brainActionDispatch';
import { useCanvasLiveSlice } from '../canvasBoardSlices';
import { CanvasTestValues } from '../testing/CanvasTestValues';
import { useCanvasBrainActionQueue } from './useCanvasBrainActionQueue';

const SLIDES = { id: 's1', type: 'creation', position: { x: 0, y: 0 }, data: { kind: 'slides', title: 'Deck' } };

/** The wiring `useCanvasSessionActions` does: `setPresentMode` is the LIVE slice's, handed to the queue with the rest of the handlers. */
function Queue({ setNotice }: { setNotice: (text: string) => void }) {
  const { setPresentMode } = useCanvasLiveSlice();
  useCanvasBrainActionQueue({ handlers: { setPresentMode, setNotice, t: (key: string) => key } as unknown as BrainActionHandlers });
  return null;
}

describe('useCanvasBrainActionQueue', () => {
  it('regression: a queued "present" action calls setPresentMode from the live slice, performs once and does not throw', async () => {
    const setPresentMode = vi.fn();
    const setNotice = vi.fn();
    const setPendingBrainActions = vi.fn();
    expect(() => render(
      <CanvasTestValues
        board={{ nodes: [SLIDES] as never, selectedId: 's1' }}
        boardState={{ setPresentMode, presentMode: false } as never}
        sessionState={{ pendingBrainActions: [{ objectId: 's1', action: 'present' }], setPendingBrainActions } as never}
      ><Queue setNotice={setNotice} /></CanvasTestValues>,
    )).not.toThrow();
    await waitFor(() => expect(setPresentMode).toHaveBeenCalledWith(true));
    expect(setPresentMode).toHaveBeenCalledTimes(1);
    // The head of the queue is consumed, and no "no delivery adapter" notice is raised for a kind that has one.
    expect(setPendingBrainActions).toHaveBeenCalledTimes(1);
    expect(setNotice).not.toHaveBeenCalled();
  });

  it('drops a queued action whose object has gone without performing it', async () => {
    const setPresentMode = vi.fn();
    const setPendingBrainActions = vi.fn();
    render(
      <CanvasTestValues
        board={{ nodes: [] as never }}
        boardState={{ setPresentMode, presentMode: false } as never}
        sessionState={{ pendingBrainActions: [{ objectId: 'gone', action: 'present' }], setPendingBrainActions } as never}
      ><Queue setNotice={vi.fn()} /></CanvasTestValues>,
    );
    await waitFor(() => expect(setPendingBrainActions).toHaveBeenCalledTimes(1));
    expect(setPresentMode).not.toHaveBeenCalled();
  });
});
