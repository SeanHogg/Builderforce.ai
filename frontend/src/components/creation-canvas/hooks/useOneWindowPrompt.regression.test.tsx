import type { ReactNode } from 'react';
import { act, cleanup, renderHook } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import { emptyReplayLog, initialWorld } from '@builderforce/agent-world';

/* regression: opening a session's World beside its chat sent the session's first prompt a second time, from where nobody could see it. */

const report = vi.hoisted(() => vi.fn());
vi.mock('@/lib/localFirst/reportLocalFirstFailure', () => ({ reportLocalFirstFailure: report }));

import { openTestLocks } from '@/domains/canvas/infrastructure/localFirst/boardTestkit';
import { BRAIN_DOCK_STORAGE_KEY } from '../brainDockPreferences';
import { HostWorldProvider } from '../hostWorld/hostWorldContext';
import { CanvasTestValues } from '../testing/CanvasTestValues';
import { hostWorldPorts } from '../testing/hostWorldPorts';
import { useCanvasProposalReview } from './useCanvasProposalReview';
import { useCanvasTurnQueue } from './useCanvasTurnQueue';
import { useOneWindowPrompt } from './useOneWindowPrompt';

const withLocks = (locks: unknown) => Object.defineProperty(navigator, 'locks', { value: locks, configurable: true });
afterEach(() => { cleanup(); withLocks(undefined); vi.clearAllMocks(); });

const panel = (sessionId = 's1') => {
  const send = vi.fn();
  const page = renderHook(() => useOneWindowPrompt(sessionId));
  return { send, ask: () => act(async () => { page.result.current('initial:1', send); }), close: page.unmount };
};

it('regression: one prompt of one session is sent by one of its panels', async () => {
  withLocks(openTestLocks());
  const first = panel(), second = panel(), other = panel('s2');
  await first.ask();
  await second.ask();
  await other.ask();
  expect(first.send).toHaveBeenCalledTimes(1);
  expect(second.send).not.toHaveBeenCalled();
  expect(other.send).toHaveBeenCalledTimes(1);
});

it('regression: a panel that closed gives the prompt back', async () => {
  const locks = openTestLocks();
  withLocks(locks);
  const first = panel();
  await first.ask();
  expect(locks.held.size).toBe(1);
  first.close();
  await vi.waitFor(() => expect(locks.held.size).toBe(0));
});

it('regression: where no one can be asked the prompt is sent, and a question that failed is reported', async () => {
  const plain = panel();
  await plain.ask();
  expect(plain.send).toHaveBeenCalledTimes(1);
  const failure = new Error('locks are off');
  withLocks({ request: async () => { throw failure; } });
  const broken = panel();
  await broken.ask();
  expect(broken.send).toHaveBeenCalledTimes(1);
  expect(report).toHaveBeenCalledWith('useOneWindowPrompt', failure);
});

const asked = [{ id: 'm1', clientMessageId: 'initial:1', messageRole: 'user', body: 'Build a shop', createdAt: '2026-11-24T12:00:00.000Z' }];

/** A session opened with a prompt nobody has answered yet, in its chat or in a World its host draws. */
async function openSession(hosted: boolean, { phoneViewport = false, setBrainDock = vi.fn() } = {}) {
  const evaluateCanvas = vi.fn();
  const boardState = {
    phoneViewport, prompt: 'Another question', setPrompt: vi.fn(), canvasRun: { running: false },
    t: (key: string) => key, comparisonModelIds: [], setSurface: vi.fn(), describeTurnError: vi.fn(), thinking: false,
    hydratedRef: { current: true }, initialPromptSubmittedRef: { current: false }, modelComparisonStartedRef: { current: false },
  } as never;
  const wrapper = ({ children }: { children: ReactNode }) => (
    <CanvasTestValues
      host={{ initialPrompt: 'Build a shop' }}
      boardState={boardState}
      sessionState={{ setBrainDock, timeline: asked, proposedChanges: [], acceptedProposalIds: new Set(), autoApplyPending: false, setAutoApplyPending: vi.fn(), setProposedChanges: vi.fn(), setAcceptedProposalIds: vi.fn(), setPendingBrainActions: vi.fn() } as never}
      runtime={{ assistantGate: { assistantAllowed: true }, entryApp: { pending: false }, stage: {}, setAutoApplyMode: vi.fn() } as never}
    >{hosted ? <HostWorldProvider ports={hostWorldPorts()} world={initialWorld()} log={emptyReplayLog()}>{children}</HostWorldProvider> : children}</CanvasTestValues>
  );
  const { result } = renderHook(() => {
    useCanvasProposalReview({ evaluateCanvas });
    return useCanvasTurnQueue({ evaluateCanvas, exportArtifact: vi.fn() });
  }, { wrapper });
  await act(async () => undefined);
  return { evaluateCanvas, send: result.current.startCanvasTurn };
}

it('regression: a World its host draws sends nothing by itself; the session\'s chat sends its first prompt', async () => {
  expect((await openSession(true)).evaluateCanvas).not.toHaveBeenCalled();
  const { evaluateCanvas: chat } = await openSession(false);
  expect(chat).toHaveBeenCalledTimes(1);
  expect(chat).toHaveBeenCalledWith('Build a shop');
});

it('regression: Brain starts shut, and the prompt a board was started with opens it beside the board, never over a phone\'s', async () => {
  const setBrainDock = vi.fn();
  await openSession(true, { setBrainDock });
  await openSession(false, { phoneViewport: true, setBrainDock });
  expect(setBrainDock).not.toHaveBeenCalled();
  await openSession(false, { setBrainDock });
  expect(setBrainDock).toHaveBeenCalledTimes(1);
  const shut = { side: 'left', size: 'slim', width: null, open: false };
  expect(setBrainDock.mock.calls[0]![0](shut)).toEqual({ ...shut, open: true });
});

it.each([[false, false, 2], [false, true, 0], [true, false, 0]] as const)(
  'regression: typed sends reveal Brain only on a standalone desktop (hosted %s, phone %s)',
  async (hosted, phoneViewport, opens) => {
    const setBrainDock = vi.fn();
    const saved = localStorage.getItem(BRAIN_DOCK_STORAGE_KEY);
    const { send } = await openSession(hosted, { phoneViewport, setBrainDock });
    setBrainDock.mockClear();
    act(() => send('  '));
    expect(setBrainDock).not.toHaveBeenCalled();
    act(() => send());
    act(() => send('One more'));
    expect(setBrainDock).toHaveBeenCalledTimes(opens);
    for (const [update] of setBrainDock.mock.calls) {
      const shut = { side: 'right', size: 'expanded', width: 420, open: false };
      expect(update(shut)).toEqual({ ...shut, open: true });
    }
    expect(localStorage.getItem(BRAIN_DOCK_STORAGE_KEY)).toBe(saved);
  },
);
