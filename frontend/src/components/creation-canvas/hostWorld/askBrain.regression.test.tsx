import type { ReactNode } from 'react';
import { act, cleanup, fireEvent, render, renderHook, screen } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import { emptyReplayLog, initialWorld } from '@builderforce/agent-world';
import { DockedBrainProvider, useDockedBrain } from '@/lib/brain/dockedBrain';
import { useCanvasInteraction } from '../hooks/useCanvasInteraction';
import { useCanvasTurnQueue } from '../hooks/useCanvasTurnQueue';
import { CanvasTestValues } from '../testing/CanvasTestValues';
import { hostWorldPorts } from '../testing/hostWorldPorts';
import { HostWorldProvider } from './hostWorldContext';

/* regression: what a person asked in a World its host draws ran on a board with no chat, so its approval, refusal or limit showed nowhere. */

afterEach(cleanup);

/** The board's ways to Brain, in a World its host draws or on the web's own canvas. */
function openBoard({ hosted, allowed = true, prompt = '', refused = false }: { hosted: boolean; refused?: boolean; allowed?: boolean; prompt?: string }) {
  const ports = hostWorldPorts(), evaluateCanvas = vi.fn(), setBrainDock = vi.fn(), setPrompt = vi.fn();
  const wrapper = ({ children }: { children: ReactNode }) => (
    <CanvasTestValues
      boardState={{
        t: (key: string) => key, prompt, setPrompt, setActiveAgentIds: vi.fn(), canvasRun: { running: false, turn: null, error: null, pendingTurn: null },
        hydratedRef: { current: true }, viewportRef: { current: undefined }, guestLimit: null, modelRefusal: refused ? { request: prompt } : null,
      } as never}
      sessionState={{ setBrainDock } as never}
      runtime={{ appendTimeline: vi.fn(), assistantGate: { assistantAllowed: allowed }, resolvedScopeMode: 'canvas', scopedNodeIds: new Set(), presenceLive: false } as never}
    >{hosted ? <HostWorldProvider ports={ports} world={initialWorld()} log={emptyReplayLog()}>{children}</HostWorldProvider> : children}</CanvasTestValues>
  );
  const { result } = renderHook(() => ({ ...useCanvasTurnQueue({ evaluateCanvas, exportArtifact: vi.fn() }), ...useCanvasInteraction() }), { wrapper });
  return { ports, evaluateCanvas, setBrainDock, setPrompt, board: result.current };
}

it('regression: a turn asked for in a hosted World goes to the host\'s chat, and none starts on the board', () => {
  const { ports, evaluateCanvas, setPrompt, board } = openBoard({ hosted: true, prompt: ' what is next? ' });
  act(() => board.startCanvasTurn('Fix it for me'));
  act(() => board.startCanvasTurn());
  expect(vi.mocked(ports.askBrain).mock.calls).toEqual([['Fix it for me'], ['what is next?']]);
  expect(setPrompt).toHaveBeenCalledTimes(1);
  expect(setPrompt).toHaveBeenCalledWith('');
  expect(evaluateCanvas).not.toHaveBeenCalled();
});

it('regression: a turn that is not allowed is not handed over either', () => {
  const { ports, board } = openBoard({ hosted: true, allowed: false });
  act(() => board.startCanvasTurn('Fix it for me'));
  expect(ports.askBrain).not.toHaveBeenCalled();
});

it('regression: opening Brain in a hosted World opens the host\'s chat, not a dock', () => {
  const { ports, setBrainDock, board } = openBoard({ hosted: true });
  act(() => board.openBrainDock());
  expect(vi.mocked(ports.askBrain).mock.calls).toEqual([[]]);
  expect(setBrainDock).not.toHaveBeenCalled();
});

it('regression: a model refusal reveals the actions in the dock', () => {
  const { setBrainDock } = openBoard({ hosted: false, refused: true });
  expect(setBrainDock).toHaveBeenCalledTimes(1);
});

it('the web\'s own canvas runs the turn and opens its dock as before', () => {
  const { ports, evaluateCanvas, setBrainDock, board } = openBoard({ hosted: false });
  act(() => board.startCanvasTurn('Fix it for me'));
  expect(evaluateCanvas).toHaveBeenCalledWith('Fix it for me');
  expect(setBrainDock).toHaveBeenCalledTimes(1);
  expect(ports.askBrain).not.toHaveBeenCalled();
});

it('regression: a control that asks or drafts hands its text over once, and opens nothing else', () => {
  const reveal = vi.fn(), send = vi.fn(), seed = vi.fn();
  function Controls() {
    const docked = useDockedBrain()!;
    return <><button onClick={() => docked.ask('fix it')}>ask</button><button onClick={() => docked.seedComposer('use this')}>draft</button></>;
  }
  render(<DockedBrainProvider reveal={reveal} send={send} seed={seed} handsOver><Controls /></DockedBrainProvider>);
  fireEvent.click(screen.getByText('ask'));
  fireEvent.click(screen.getByText('draft'));
  expect(send).toHaveBeenCalledWith('fix it');
  expect(seed).toHaveBeenCalledWith('use this');
  expect(reveal).not.toHaveBeenCalled();
});
