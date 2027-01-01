// @vitest-environment jsdom
/** The board tells the shell it works while this window hosts an agent's run of it: the leave guard and the stage's retention read that. */
import { act, renderHook } from '@testing-library/react';
import type { ReactNode } from 'react';
import { expect, it } from 'vitest';
import { addHosted, removeHosted } from '@/lib/sessionAgents/tabRuns';
import { ActiveCanvasProvider, useOptionalActiveCanvas, type ActiveCanvas } from './ActiveCanvasContext';
import { usePublishBoardToShell } from './usePublishBoardToShell';

const RUN = { hear: async () => undefined, working: () => true,over: Promise.resolve() };
const BOARD: ActiveCanvas = {
  sessionId: 's1', persistence: 'server', focusId: null, shareOpen: false, lens: 'canvas', surface: null,
  prompt: null, present: false, modelComparisonIds: [],
};
const NO_NODES: [] = [];
const wrapper = ({ children }: { children: ReactNode }) => <ActiveCanvasProvider stageHosted>{children}</ActiveCanvasProvider>;

it('regression: a board is busy while an agent of its own session works in this window, and not once the run is over', () => {
  const { result } = renderHook(() => {
    usePublishBoardToShell('s1', NO_NODES, false);
    return useOptionalActiveCanvas();
  }, { wrapper });
  act(() => result.current!.open(BOARD));
  expect(result.current!.busy).toBe(false);

  act(() => addHosted('s10', 'a', 6, RUN));
  expect(result.current!.busy).toBe(false);
  act(() => addHosted('s1', 'a', 7, RUN));
  expect(result.current!.busy).toBe(true);
  act(() => removeHosted('s1', 'a', 7, null));
  expect(result.current!.busy).toBe(false);
  act(() => removeHosted('s10', 'a', 6, null));
});
