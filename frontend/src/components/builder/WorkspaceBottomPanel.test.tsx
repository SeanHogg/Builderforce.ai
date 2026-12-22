import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';

// The mounted xterm hands its buffer reader over once loaded; the stand-in hands over this text (or nothing, unloaded).
let terminalText = '';
let terminalLoads = true;
vi.mock('@/components/Terminal', async () => {
  const { useEffect } = await import('react');
  return {
    Terminal: ({ onBufferReader }: { onBufferReader?: (read: () => string) => void }) => {
      useEffect(() => { if (terminalLoads) onBufferReader?.(() => terminalText); }, [onBufferReader]);
      return null;
    },
  };
});
let narrow = false;
vi.mock('@/lib/useIsMobile', () => ({ useIsMobile: () => narrow }));
vi.mock('./ProblemsPanel', () => ({ ProblemsPanel: () => null }));
vi.mock('./ConsolePanel', () => ({ ConsolePanel: () => null }));

import { sendWorkspaceCommand, type BottomPanelTab } from '@/lib/workspace/workspaceCommands';
import { clearBuildFailures, recordBuildFailure } from '@/lib/buildDiagnostics';
import { clearConsoleEntries, recordConsoleMessage } from '@/lib/previewConsole';
import { WorkspaceBottomPanel } from './WorkspaceBottomPanel';

const PROJECT = 21;
const toggle = (panel: BottomPanelTab) => act(() => { sendWorkspaceCommand(PROJECT, { type: 'togglePanel', panel }); });
const selected = () => screen.queryByRole('tab', { selected: true })?.textContent ?? null;

afterEach(() => cleanup());

describe('WorkspaceBottomPanel togglePanel', () => {
  it('opens, switches tabs, and closes on the tab already showing', () => {
    render(<WorkspaceBottomPanel projectId={PROJECT} onTerminalReady={vi.fn()} onTerminalInput={vi.fn()} />);
    expect(selected()).toBeNull();

    toggle('terminal');
    expect(selected()).toBe('builderPanels.terminal');

    toggle('console');
    expect(selected()).toBe('builderPanels.console');

    toggle('console');
    expect(selected()).toBeNull();
  });
});

describe('regression: hosted in the object panel, the closed bar is not drawn', () => {
  it('regression: no closed status strip (run state, model, Terminal ↑) when the layout hosts it; Terminal still opens on its command', () => {
    render(<WorkspaceBottomPanel projectId={PROJECT} barHosted problemsHosted summary={<span>Stopped</span>} trailing={<span>model line</span>} onTerminalReady={vi.fn()} onTerminalInput={vi.fn()} />);
    expect(screen.getByTestId('workspace-bottom-bar')).not.toBeVisible();
    expect(screen.queryByText('Stopped')).toBeNull();
    expect(screen.queryByText('model line')).toBeNull();
    toggle('terminal');
    expect(screen.getByTestId('workspace-bottom-bar')).toBeVisible();
    expect(selected()).toBe('builderPanels.terminal');
  });

  it('regression: an unhosted bar (Studio) still shows its closed strip', () => {
    render(<WorkspaceBottomPanel projectId={PROJECT} summary={<span>Stopped</span>} onTerminalReady={vi.fn()} onTerminalInput={vi.fn()} />);
    expect(screen.getByText('Stopped')).toBeInTheDocument();
  });
});

describe('regression: one terminal, three tabs', () => {
  it('regression: there is no Output tab — Terminal · Problems · Console, one terminal pane', () => {
    clearBuildFailures(PROJECT);
    clearConsoleEntries(PROJECT);
    render(<WorkspaceBottomPanel projectId={PROJECT} onTerminalReady={vi.fn()} onTerminalInput={vi.fn()} />);
    toggle('terminal');
    expect(screen.getAllByRole('tab').map((tab) => tab.textContent)).toEqual([
      'builderPanels.terminal', 'builderPanels.problems', 'builderPanels.console',
    ]);
    expect(screen.queryByRole('tab', { name: 'builderPanels.output' })).toBeNull();
    expect(screen.getAllByRole('tabpanel', { hidden: true })).toHaveLength(3);
  });
});

describe('regression: the open panel copies the tab showing', () => {
  const writeText = vi.fn<(text: string) => Promise<void>>();

  beforeEach(() => {
    writeText.mockReset().mockResolvedValue(undefined);
    Object.defineProperty(navigator, 'clipboard', { value: { writeText }, configurable: true });
    clearBuildFailures(PROJECT);
    clearConsoleEntries(PROJECT);
    terminalText = '';
    terminalLoads = true;
    narrow = false;
  });

  const copy = async (name: string) => {
    await act(async () => { fireEvent.click(screen.getByRole('button', { name })); });
    await waitFor(() => expect(writeText).toHaveBeenCalledTimes(1));
    return writeText.mock.calls[0][0];
  };

  it('regression: Terminal copies the whole terminal buffer', async () => {
    terminalText = '$ npm run build\nbuilt in 2s';
    render(<WorkspaceBottomPanel projectId={PROJECT} onTerminalReady={vi.fn()} onTerminalInput={vi.fn()} />);
    toggle('terminal');
    expect(await copy('builderPanels.copyTerminal')).toBe('$ npm run build\nbuilt in 2s');
  });

  it('regression: Problems copies every recorded failure', async () => {
    recordBuildFailure(PROJECT, { source: 'build', command: 'npm run build', message: 'Cannot find module x', detail: 'at src/a.ts' });
    render(<WorkspaceBottomPanel projectId={PROJECT} onTerminalReady={vi.fn()} onTerminalInput={vi.fn()} />);
    toggle('problems');
    const text = await copy('builderPanels.copyProblems');
    expect(text).toContain('BUILD');
    expect(text).toContain('npm run build');
    expect(text).toContain('Cannot find module x');
    expect(text).toContain('at src/a.ts');
  });

  it('regression: Console copies its entries as [level] text lines', async () => {
    recordConsoleMessage(PROJECT, { level: 'error', text: 'boom' });
    recordConsoleMessage(PROJECT, { level: 'log', text: 'hello' });
    render(<WorkspaceBottomPanel projectId={PROJECT} onTerminalReady={vi.fn()} onTerminalInput={vi.fn()} />);
    toggle('console');
    expect(await copy('builderPanels.copyConsole')).toBe('[error] boom\n[log] hello');
  });

  it('regression: Copy is disabled — never "Copied" — when the tab showing has nothing to copy', () => {
    terminalLoads = false;
    render(<WorkspaceBottomPanel projectId={PROJECT} onTerminalReady={vi.fn()} onTerminalInput={vi.fn()} />);
    for (const [tab, name] of [['terminal', 'copyTerminal'], ['problems', 'copyProblems'], ['console', 'copyConsole']] as const) {
      act(() => { sendWorkspaceCommand(PROJECT, { type: 'showPanel', panel: tab }); });
      const button = screen.getByRole('button', { name: `builderPanels.${name}` });
      expect(button).toBeDisabled();
      fireEvent.click(button);
    }
    expect(writeText).not.toHaveBeenCalled();
    expect(screen.queryByText('common.copied')).toBeNull();
  });

  it('regression: at a phone width Copy is icon-only (no visible label) and keeps its accessible name', async () => {
    narrow = true;
    terminalText = 'ready';
    render(<WorkspaceBottomPanel projectId={PROJECT} onTerminalReady={vi.fn()} onTerminalInput={vi.fn()} />);
    toggle('terminal');
    expect(screen.queryByText('common.copy')).toBeNull();
    expect(await copy('builderPanels.copyTerminal')).toBe('ready');
  });
});
