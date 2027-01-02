// @vitest-environment jsdom
import { describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import type { PreviewPhase } from './useWorkspaceRun';

vi.mock('./usePreviewFreshness', () => ({ usePreviewFreshness: () => ({ updatedAt: null, now: 0 }) }));
vi.mock('./useFixWithBrain', () => ({ useFixWithBrain: () => null }));
vi.mock('./useBuildFailures', () => ({ useBuildFailures: () => [] }));

import { PreviewPane } from './PreviewPane';

const edit = { armed: false, arm: vi.fn(), unresolved: false, frameRef: { current: null } } as never;

function pane({ url, onRestart = vi.fn(), ...props }: { url?: string; phase: PreviewPhase; hasAgents?: boolean; onOpenAgents?: () => void; elsewhere?: boolean; stopped?: boolean; onRestart?: () => void }) {
  return render(<PreviewPane projectId={7 as never} projectName="kit" step={null} runnable
    onRestart={onRestart} edit={edit} framing="frame" url={url} {...props} />);
}

describe('workspace preview', () => {
  it('opens the World Agents drawer from a run without a web page', () => {
    const onOpenAgents = vi.fn();
    pane({ phase: 'noWebPreview', hasAgents: true, onOpenAgents });
    expect(screen.queryByTitle('ide.previewTitle')).toBeNull();
    expect(screen.queryByText('ide.workspace.statusLive')).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'ide.workspace.openWorldAgents' }));
    expect(onOpenAgents).toHaveBeenCalledOnce();
  });

  it('shows startup while an exposed page has no URL', () => {
    pane({ phase: 'starting', hasAgents: true });
    expect(screen.getByText('ide.workspace.startingTitle')).toBeVisible();
    expect(screen.queryByTitle('ide.previewTitle')).toBeNull();
  });

  it('regression: an app another one replaced says so and can be run here, instead of "starting" for ever', () => {
    const onRestart = vi.fn();
    pane({ phase: 'idle', elsewhere: true, onRestart });
    expect(screen.queryByText('ide.workspace.startingTitle')).toBeNull();
    expect(screen.getByText('ide.workspace.elsewhereTitle')).toBeVisible();
    fireEvent.click(screen.getByRole('button', { name: 'ide.workspace.runHere' }));
    expect(onRestart).toHaveBeenCalledOnce();
  });

  it('regression: an app that was stopped says it is stopped and can be started again; one never started is starting', () => {
    const onRestart = vi.fn();
    const { unmount } = pane({ phase: 'idle', stopped: true, onRestart });
    expect(screen.queryByText('ide.workspace.startingTitle')).toBeNull();
    expect(screen.getAllByText('ide.workspace.statusStopped').length).toBeGreaterThan(0);
    fireEvent.click(screen.getByRole('button', { name: 'ide.workspace.runHere' }));
    expect(onRestart).toHaveBeenCalledOnce();
    unmount();
    pane({ phase: 'idle' });
    expect(screen.getByText('ide.workspace.startingTitle')).toBeVisible();
  });

  it('an app that is running says nothing about another one', () => {
    pane({ phase: 'live', url: 'https://preview.example/', elsewhere: true });
    expect(screen.queryByText('ide.workspace.elsewhereTitle')).toBeNull();
  });

  it('renders a failed boot without framing a page', () => {
    pane({ phase: 'failed' });
    expect(screen.getByText('ide.workspace.failedTitle')).toBeVisible();
    expect(screen.queryByTitle('ide.previewTitle')).toBeNull();
  });

  it('frames the website with the existing sandbox and shows its live address', () => {
    pane({ phase: 'live', url: 'https://preview.example/' });
    expect(screen.getByText('ide.workspace.statusLive')).toBeVisible();
    const frame = screen.getByTitle('ide.previewTitle');
    expect(frame).toHaveAttribute('src', 'https://preview.example/');
    expect(frame).toHaveAttribute('sandbox', 'allow-scripts allow-same-origin allow-forms allow-popups');
  });
});
