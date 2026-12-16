import { afterEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, render, screen } from '@testing-library/react';

vi.mock('@/components/Terminal', () => ({ Terminal: () => null }));
vi.mock('./ProblemsPanel', () => ({ ProblemsPanel: () => null }));
vi.mock('./ConsolePanel', () => ({ ConsolePanel: () => null }));

import { sendWorkspaceCommand, type BottomPanelTab } from '@/lib/workspace/workspaceCommands';
import { WorkspaceBottomPanel } from './WorkspaceBottomPanel';

const PROJECT = 21;
const toggle = (panel: BottomPanelTab) => act(() => { sendWorkspaceCommand(PROJECT, { type: 'togglePanel', panel }); });
const selected = () => screen.queryByRole('tab', { selected: true })?.textContent ?? null;

afterEach(() => cleanup());

describe('WorkspaceBottomPanel togglePanel', () => {
  it('opens, switches tabs, and closes on the tab already showing', () => {
    render(<WorkspaceBottomPanel projectId={PROJECT} onTerminalReady={vi.fn()} onTerminalInput={vi.fn()} onOutputReady={vi.fn()} />);
    expect(selected()).toBeNull();

    toggle('terminal');
    expect(selected()).toBe('builderPanels.terminal');

    toggle('output');
    expect(selected()).toBe('builderPanels.output');

    toggle('output');
    expect(selected()).toBeNull();
  });
});

describe('regression: hosted in the object panel, the closed bar is not drawn', () => {
  it('regression: no closed status strip (run state, model, Terminal ↑) when the layout hosts it; Terminal still opens on its command', () => {
    render(<WorkspaceBottomPanel projectId={PROJECT} barHosted problemsHosted summary={<span>Stopped</span>} trailing={<span>model line</span>} onTerminalReady={vi.fn()} onTerminalInput={vi.fn()} onOutputReady={vi.fn()} />);
    expect(screen.getByTestId('workspace-bottom-bar')).not.toBeVisible();
    expect(screen.queryByText('Stopped')).toBeNull();
    expect(screen.queryByText('model line')).toBeNull();
    toggle('terminal');
    expect(screen.getByTestId('workspace-bottom-bar')).toBeVisible();
    expect(selected()).toBe('builderPanels.terminal');
  });

  it('regression: an unhosted bar (Studio) still shows its closed strip', () => {
    render(<WorkspaceBottomPanel projectId={PROJECT} summary={<span>Stopped</span>} onTerminalReady={vi.fn()} onTerminalInput={vi.fn()} onOutputReady={vi.fn()} />);
    expect(screen.getByText('Stopped')).toBeInTheDocument();
  });
});
