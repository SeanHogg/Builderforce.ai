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
