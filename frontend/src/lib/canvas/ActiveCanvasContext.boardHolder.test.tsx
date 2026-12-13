// @vitest-environment jsdom
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { ActiveCanvasProvider, useOptionalActiveCanvas, type ActiveCanvas } from './ActiveCanvasContext';
import { activeBoardSessionId } from './activeBoardSessionId';

const board = (sessionId: string): ActiveCanvas => ({
  sessionId,
  persistence: 'server',
  focusId: null,
  shareOpen: false,
  lens: 'canvas',
  surface: null,
  prompt: null,
  present: false,
  modelComparisonIds: [],
});

function Probe() {
  const canvas = useOptionalActiveCanvas()!;
  return <button onClick={() => canvas.open(board('board-9'))}>open</button>;
}

describe('ActiveCanvasProvider publishes the open board for the workforce canvas port', () => {
  it('regression: the holder is loaded on demand (not a static root-layout import) and still names the open board', async () => {
    render(<ActiveCanvasProvider stageHosted><Probe /></ActiveCanvasProvider>);
    fireEvent.click(screen.getByText('open'));
    await waitFor(() => expect(activeBoardSessionId()).toBe('board-9'));
  });
});

describe('ActiveCanvasProvider reports a holder that fails to load', () => {
  it('regression: a rejected on-demand holder import is reported through recordedFailure', async () => {
    vi.resetModules();
    const reported = vi.fn();
    const recordedFailure = vi.fn(() => reported);
    vi.doMock('@/lib/reportError', () => ({ recordedFailure }));
    vi.doMock('./activeBoardSessionId', () => { throw new Error('chunk failed'); });
    try {
      const { ActiveCanvasProvider: Fresh } = await import('./ActiveCanvasContext');
      render(<Fresh stageHosted><div /></Fresh>);
      await waitFor(() => expect(reported).toHaveBeenCalled());
      expect(recordedFailure).toHaveBeenCalledWith('Publishing the open board for the workforce canvas port', undefined);
    } finally {
      vi.doUnmock('./activeBoardSessionId');
      vi.doUnmock('@/lib/reportError');
      vi.resetModules();
    }
  });
});
