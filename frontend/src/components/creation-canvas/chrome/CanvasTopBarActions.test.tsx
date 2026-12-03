// @vitest-environment jsdom
import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';

const world = vi.hoisted(() => ({
  share: vi.fn(),
  publish: vi.fn(),
}));

vi.mock('@/components/studio/StudioSyncStatus', () => ({ StudioSyncIndicator: () => <span role="status">saved</span> }));
vi.mock('@/lib/canvas/ActiveCanvasContext', () => ({ useOptionalActiveCanvas: () => ({ active: { sessionId: 's1' } }) }));
vi.mock('@/lib/canvas/boardTopBarActions', () => ({
  useBoardTopBarActions: () => ({ sessionId: 's1', share: { run: world.share }, publish: { run: world.publish } }),
}));

const { CanvasTopBarActions } = await import('./CanvasTopBarActions');

describe('CanvasTopBarActions', () => {
  it('draws Saved, Share and Publish and runs the published handlers', () => {
    render(<CanvasTopBarActions />);
    expect(screen.getByRole('status')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'creationCanvas.workspaceViews.topBar.share' }));
    fireEvent.click(screen.getByRole('button', { name: 'creationCanvas.workspaceViews.topBar.publish' }));
    expect(world.share).toHaveBeenCalledTimes(1);
    expect(world.publish).toHaveBeenCalledTimes(1);
  });

  it('regression: Share and Publish carry the module classes the phone rule hides, and no inline style that would defeat it', () => {
    render(<CanvasTopBarActions />);
    for (const key of ['share', 'publish']) {
      const button = screen.getByRole('button', { name: `creationCanvas.workspaceViews.topBar.${key}` });
      expect(button.className).toContain(key);
      expect(button.getAttribute('style')).toBeNull();
    }
    expect(screen.getByTestId('canvas-top-bar-actions').getAttribute('style')).toBeNull();
  });
});
