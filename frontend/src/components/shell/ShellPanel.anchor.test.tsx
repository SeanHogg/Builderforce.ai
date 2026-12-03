import { act, cleanup, render, screen, waitFor } from '@testing-library/react';
import { useEffect } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ShellPanel } from './ShellPanel';
import { ReferenceChromeProvider } from '@/lib/referenceChrome';
import { ActiveCanvasProvider, useOptionalActiveCanvas, type ActiveCanvas } from '@/lib/canvas/ActiveCanvasContext';
import { publishBrainDockLive, setPanelAnchored, usePanelAnchored } from '@/lib/canvas/panelDockLink';
import { installMatchMedia, type PhoneViewportHandle } from '@/test/phoneViewport';

/**
 * Over a board whose Brain is docked LEFT, the destination panel opens to the RIGHT of
 * it (design `placePanel`). ShellPanel decides that from the canvas; SlideOutPanel only
 * follows the length it is given.
 */

vi.mock('./ShellIndex', () => ({
  ShellIndex: () => null,
  useShellDestination: () => ({ group: null, items: [], routeActiveId: '' }),
}));

const BOARD: ActiveCanvas = {
  sessionId: 'local-abc',
  persistence: 'local',
  focusId: null,
  shareOpen: false,
  lens: 'canvas',
  surface: null,
  prompt: null,
  present: false,
  modelComparisonIds: [],
};

function SeedBoard() {
  const open = useOptionalActiveCanvas()?.open;
  useEffect(() => { open?.(BOARD); }, [open]);
  return null;
}

function AnchoredProbe() {
  return <span data-testid="anchored">{String(usePanelAnchored())}</span>;
}

function Harness({ withBoard = true }: { withBoard?: boolean }) {
  return (
    <ActiveCanvasProvider stageHosted>
      <ReferenceChromeProvider>
        {withBoard && <SeedBoard />}
        <AnchoredProbe />
        <ShellPanel><p>body</p></ShellPanel>
      </ReferenceChromeProvider>
    </ActiveCanvasProvider>
  );
}

const dock = Symbol('dock');
let viewport: PhoneViewportHandle;

beforeEach(() => {
  window.localStorage.clear();
  viewport = installMatchMedia(1400);
});
afterEach(() => {
  publishBrainDockLive(dock, null);
  setPanelAnchored(false);
  viewport.restore();
  cleanup();
});

describe('ShellPanel anchored beside the Brain', () => {
  it('sits at the dock\'s right edge when a board is open and the Brain is docked left', async () => {
    render(<Harness />);
    act(() => publishBrainDockLive(dock, { side: 'left', width: 330, right: 330 }));
    const panel = await screen.findByRole('dialog');
    await waitFor(() => expect(panel).toHaveAttribute('data-anchored', 'true'));
    expect(panel.style.left).toBe('330px');
    // …and it tells the stage, so the Brain dock is not inerted.
    expect(screen.getByTestId('anchored')).toHaveTextContent('true');
  });

  it('follows the dock when it is dragged wider', async () => {
    render(<Harness />);
    act(() => publishBrainDockLive(dock, { side: 'left', width: 330, right: 330 }));
    const panel = await screen.findByRole('dialog');
    await waitFor(() => expect(panel.style.left).toBe('330px'));
    act(() => publishBrainDockLive(dock, { side: 'left', width: 520, right: 520 }));
    await waitFor(() => expect(panel.style.left).toBe('520px'));
  });

  it('regression: a right-docked Brain leaves the panel exactly where it was', async () => {
    render(<Harness />);
    act(() => publishBrainDockLive(dock, { side: 'right', width: 330, right: 1400 }));
    const panel = await screen.findByRole('dialog');
    expect(panel).not.toHaveAttribute('data-anchored');
    expect(panel.getAttribute('aria-modal')).toBe('true');
    expect(screen.getByTestId('anchored')).toHaveTextContent('false');
  });

  it('regression: with no board there is nothing to sit beside', async () => {
    render(<Harness withBoard={false} />);
    act(() => publishBrainDockLive(dock, { side: 'left', width: 330, right: 330 }));
    const panel = await screen.findByRole('dialog');
    expect(panel).not.toHaveAttribute('data-anchored');
  });
});
