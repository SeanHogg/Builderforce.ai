import { renderHook } from '@testing-library/react';
import { expect, it, vi } from 'vitest';
import { cardAddress, sendWorkspaceCommand } from '@/lib/workspace/workspaceCommands';
import { useRunOnCommand } from './useAutoRun';
import type { RunPhase } from './useWorkspaceRun';

const CARD = cardAddress('card-a');

function askedAt(phase: RunPhase, runnable = true) {
  const run = vi.fn(async () => undefined);
  const nothingToRun = vi.fn();
  const hook = renderHook(() => useRunOnCommand({ address: CARD, runnable, phase, run }));
  sendWorkspaceCommand(CARD, { type: 'openSettings' });
  expect(run).not.toHaveBeenCalled();
  sendWorkspaceCommand(CARD, { type: 'run', nothingToRun });
  hook.unmount();
  return { runs: run.mock.calls.length, refused: nothingToRun.mock.calls.length };
}

it.each(['idle', 'failed', 'blocked'] as const)('regression: an app that is %s starts when told to', (phase) => {
  expect(askedAt(phase)).toEqual({ runs: 1, refused: 0 });
});

it.each(['starting', 'live'] as const)('regression: an app that is %s is left alone', (phase) => {
  expect(askedAt(phase)).toEqual({ runs: 0, refused: 0 });
  expect(askedAt(phase, false)).toEqual({ runs: 0, refused: 0 });
});

it('regression: an app with nothing to start from says so at once', () => {
  expect(askedAt('idle', false)).toEqual({ runs: 0, refused: 1 });
});

it('regression: a copied card never starts the other one, and one not open yet starts when it opens', async () => {
  const first = vi.fn(async () => undefined), copy = vi.fn(async () => undefined);
  const open = renderHook(() => useRunOnCommand({ address: CARD, runnable: true, phase: 'idle', run: first }));
  const other = cardAddress('card-b');
  sendWorkspaceCommand(other, { type: 'run' }, { whenReady: true });
  expect(first).not.toHaveBeenCalled();
  const opened = renderHook(() => useRunOnCommand({ address: other, runnable: true, phase: 'idle', run: copy }));
  await vi.waitFor(() => expect(copy).toHaveBeenCalledOnce());
  expect(first).not.toHaveBeenCalled();
  open.unmount();
  opened.unmount();
});
