// @vitest-environment jsdom
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { describe, expect, it, vi } from 'vitest';
import { useComposerControls } from './useComposerControls';

// The bridge calls `acquireVsCodeApi()` at module load (the VS Code webview handle); this hook only posts, so stub it.
vi.mock('../bridge/vscodeBridge', () => ({ post: vi.fn() }));

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

type Controls = ReturnType<typeof useComposerControls>;

const args = {
  chatMode: 'chat' as const,
  selectMode: () => {},
  memoryEnabled: true,
  setMemoryEnabled: () => {},
  autoApprove: false,
  setAutoApproveMode: () => {},
  historyOpen: false,
  toggleHistory: () => {},
  historyId: 'history',
  openChat: vi.fn(),
  canCopy: true,
  copyTranscript: () => {},
  t: (_key: string, fallback: string) => fallback,
};

function Probe({ sink }: { sink: Controls[] }) {
  sink.push(useComposerControls(args));
  return null;
}

describe('useComposerControls', () => {
  it('regression: the control groups keep their identity across a re-render (a streamed token must not rebuild them)', () => {
    const root = createRoot(document.createElement('div'));
    const sink: Controls[] = [];
    act(() => { root.render(<Probe sink={sink} />); });
    act(() => { root.render(<Probe sink={sink} />); });
    const [first, last] = [sink[0]!, sink[sink.length - 1]!];
    expect(last.modeControl).toBe(first.modeControl);
    expect(last.memoryControl).toBe(first.memoryControl);
    expect(last.autoModeControl).toBe(first.autoModeControl);
    expect(last.menuActions).toBe(first.menuActions);
    expect(last.historyControl).toEqual({ open: false, onToggle: args.toggleHistory, controls: 'history' });
    act(() => last.onNewChat());
    expect(args.openChat).toHaveBeenCalledWith(null);
    act(() => root.unmount());
  });
});
