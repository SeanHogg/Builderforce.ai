import type { ReactNode } from 'react';
import { act, cleanup, renderHook } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import type { CanvasObject } from '@/domains/canvas/domain/canvasObject';

/* regression: a folder that was only looked at left an empty session on the device, and later in the workspace. */

vi.mock('@/lib/localFirst/reportLocalFirstFailure', () => ({ reportLocalFirstFailure: vi.fn() }));

import { addHostDraft, isUntouchedDraft } from '@/domains/canvas/infrastructure/localFirst/hostDrafts';
import { CanvasTestValues } from '../testing/CanvasTestValues';
import { useBoardAutosave } from './useBoardAutosave';

const object = (kind: string): CanvasObject => ({ id: kind, type: 'creation', position: { x: 0, y: 0 }, data: { kind, title: kind } } as CanvasObject);
const commit = vi.fn(async (_state: { board: { nodes: readonly CanvasObject[] } }) => ({ written: 1, deleted: 0, conflicts: [], versions: {}, merged: {} }));
const ensureBoardSession = vi.fn(async () => ({ commit }));
const message = { id: 'm1', clientMessageId: 'm1', messageRole: 'user', body: 'Hello', createdAt: '2026-11-24T12:00:00.000Z' };

/** A host's draft on screen with nothing on it. */
function openDraft(sessionId: string) {
  addHostDraft(sessionId);
  const boardState = { hydratedRef: { current: true }, lastSavedGraphRef: { current: '' }, viewportRef: { current: undefined }, t: (key: string) => key } as never;
  let nodes: CanvasObject[] = [], timeline: unknown[] = [];
  const wrapper = ({ children }: { children: ReactNode }) => (
    <CanvasTestValues board={{ nodes } as never} boardState={boardState} session={{ sessionId, canEdit: true }} sessionState={{ timeline } as never}>{children}</CanvasTestValues>
  );
  const page = renderHook(() => useBoardAutosave({ ensureBoardSession } as never), { wrapper });
  return {
    put: (...next: CanvasObject[]) => { nodes = next; page.rerender(); },
    say: () => { timeline = [message]; page.rerender(); },
    close: () => page.unmount(),
  };
}
const wait = () => act(() => vi.advanceTimersByTimeAsync(600));

beforeEach(() => { vi.useFakeTimers(); });
afterEach(() => { cleanup(); vi.useRealTimers(); vi.clearAllMocks(); });

it('regression: a draft that was only looked at is not saved, not when it closes either', async () => {
  const { put, close } = openDraft('looked-at');
  await wait();
  // The conversation's own card is not something the person put there.
  put(object('chat'));
  await wait();
  close();
  await wait();
  expect(ensureBoardSession).not.toHaveBeenCalled();
  expect(isUntouchedDraft('looked-at')).toBe(true);
});

it('regression: the first object on it is saved, and so is an emptied draft after that', async () => {
  const { put } = openDraft('worked-on');
  await wait();
  put(object('sticky'));
  expect(isUntouchedDraft('worked-on')).toBe(false);
  await wait();
  expect(commit.mock.calls.map(([{ board }]) => board.nodes.map(({ id }) => id))).toEqual([['sticky']]);
  put();
  await wait();
  expect(commit.mock.calls.at(-1)![0].board.nodes).toEqual([]);
  expect(commit).toHaveBeenCalledTimes(2);
});

it('regression: a first message alone is saved too', async () => {
  const { say } = openDraft('talked-in');
  await wait();
  say();
  await wait();
  expect(commit).toHaveBeenCalledTimes(1);
});
