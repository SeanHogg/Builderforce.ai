// @vitest-environment jsdom
import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';

const world = vi.hoisted(() => ({
  share: vi.fn(),
}));

vi.mock('@/components/studio/StudioSyncStatus', () => ({ StudioSyncIndicator: () => <span role="status">saved</span> }));
vi.mock('@/lib/canvas/ActiveCanvasContext', () => ({ useOptionalActiveCanvas: () => ({ active: { sessionId: 's1' } }) }));
vi.mock('@/lib/canvas/boardTopBarActions', () => ({
  useBoardTopBarActions: () => ({ sessionId: 's1', share: { run: world.share } }),
}));

const { CanvasTopBarActions, BoardActionButtons } = await import('./CanvasTopBarActions');

describe('CanvasTopBarActions', () => {
  it('draws Saved and Share and runs the published Share handler', () => {
    render(<CanvasTopBarActions />);
    expect(screen.getByRole('status')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'creationCanvas.workspaceViews.topBar.share' }));
    expect(world.share).toHaveBeenCalledTimes(1);
  });

  it('regression: the global header no longer offers Publish or Stop/Restart (moved to the object panel, user decision 2026-12-12)', () => {
    render(<CanvasTopBarActions />);
    expect(screen.queryByRole('button', { name: /publish/i })).toBeNull();
    expect(screen.queryByRole('button', { name: /stop|restart/i })).toBeNull();
  });

  it('draws the open-the-app control right after Share', () => {
    const run = vi.fn();
    render(<BoardActionButtons share={{ run: world.share }} run={<button onClick={run}>Run</button>} />);
    const share = screen.getByRole('button', { name: 'creationCanvas.workspaceViews.topBar.share' });
    expect(share.nextElementSibling).toBe(screen.getByRole('button', { name: 'Run' }));
    fireEvent.click(screen.getByRole('button', { name: 'Run' }));
    expect(run).toHaveBeenCalledOnce();
  });

  it('regression: Share carries the module class the phone rule hides, and no inline style that would defeat it', () => {
    render(<CanvasTopBarActions />);
    const button = screen.getByRole('button', { name: 'creationCanvas.workspaceViews.topBar.share' });
    expect(button.className).toContain('share');
    expect(button.getAttribute('style')).toBeNull();
    expect(screen.getByTestId('canvas-top-bar-actions').getAttribute('style')).toBeNull();
  });
});
