/**
 * A signed-in board lost its camera: `onViewportChange` saved only a local board's, so a pan (or the camera framing a dropped
 * card) followed by a reload came back to the older camera, with the new cards out of the pane and so not drawn.
 */
import type { ReactNode } from 'react';
import { cleanup, renderHook } from '@testing-library/react';
import { indexedDB } from 'fake-indexeddb';
import { afterEach, describe, expect, it, vi } from 'vitest';

const report = vi.hoisted(() => vi.fn());
vi.mock('@/lib/localFirst/reportLocalFirstFailure', () => ({ reportLocalFirstFailure: report }));

import { storedCameraOf } from '@/domains/canvas/infrastructure/localFirst/boardCamera';
import { createBoard } from '@/domains/canvas/infrastructure/localFirst/boardCommit';
import { readBoard } from '@/domains/canvas/infrastructure/localFirst/boardReplica';
import { openBoardSession } from '@/domains/canvas/infrastructure/localFirst/boardSession';
import { ACCOUNT, boardOf, openTestStore, sticky, testContext, uuid } from '@/domains/canvas/infrastructure/localFirst/boardTestkit';
import { CanvasTestValues } from '../testing/CanvasTestValues';
import { useCanvasInteraction } from './useCanvasInteraction';

const open: Array<{ close(): void }> = [];
afterEach(() => {
  cleanup();
  for (const handle of open.splice(0)) handle.close();
  vi.clearAllMocks();
});

const viewport = { x: 120, y: -40, zoom: 1.25 };

/** The hook over a real stored board this tab has open, as a signed-in viewer (the camera is theirs all the same). */
async function openServerBoard(hydrated: boolean, presenceLive = false) {
  const store = openTestStore(indexedDB, `interaction-viewport-${uuid()}`);
  open.push(store);
  const ctx = testContext(store);
  const boardId = uuid();
  await createBoard(ctx, { boardId, destination: ACCOUNT, header: { title: 'Board' }, board: boardOf([sticky(uuid(), 0)]) });
  const session = openBoardSession(ctx, (await readBoard(store, boardId))!);
  open.push({ close: () => session.dispose() });
  const persistSnapshot = vi.fn(), sendPresence = vi.fn();
  const facts = { sessionId: boardId, persistence: 'server', role: 'viewer', canEdit: false } as const;
  const wrapper = ({ children }: { children: ReactNode }) => (
    <CanvasTestValues
      session={facts}
      boardState={{ hydratedRef: { current: hydrated }, viewportRef: { current: undefined }, canvasGesture: 'pan', drawing: null, drawingMode: false } as never}
      sessionState={{}}
      runtime={{ presenceLive, sendPresence, persistSnapshot } as never}
    >{children}</CanvasTestValues>
  );
  const { result } = renderHook(() => useCanvasInteraction(), { wrapper });
  return { session, persistSnapshot, sendPresence, interaction: result.current, read: async () => (await readBoard(store, boardId))! };
}

describe('the camera of a signed-in board', () => {
  it('regression: a pan is saved with no card changed', async () => {
    const { session, persistSnapshot, interaction, read } = await openServerBoard(true);
    const before = await read();
    interaction.onViewportChange(viewport);
    await session.exclusive(async () => undefined);
    const after = await read();
    expect(after.header.payload.viewport).toEqual(viewport);
    expect(after.versions).toEqual(before.versions);
    expect(persistSnapshot).not.toHaveBeenCalled();
    expect(report).not.toHaveBeenCalled();
  });

  it('regression: a kept view that is forgotten is no move: the board keeps none, and who follows is told of none', async () => {
    const { session, sendPresence, interaction, read } = await openServerBoard(true, true);
    interaction.onViewportChange(viewport);
    expect(sendPresence.mock.calls).toEqual([[{ viewport }]]);
    interaction.forgetViewport();
    await session.exclusive(async () => undefined);
    expect(storedCameraOf((await read()).header.payload.viewport)).toBeUndefined();
    expect(sendPresence).toHaveBeenCalledTimes(1);
  });

  it('saves nothing before the board is hydrated', async () => {
    const { session, interaction, read } = await openServerBoard(false);
    interaction.onViewportChange(viewport);
    await session.exclusive(async () => undefined);
    expect((await read()).header.payload.viewport).toBeUndefined();
  });

  it('regression: a camera that cannot be saved is reported, not swallowed', async () => {
    const { session, interaction } = await openServerBoard(true);
    const failure = new Error('store closed');
    vi.spyOn(session, 'keepViewport').mockRejectedValue(failure);
    interaction.onViewportChange(viewport);
    await vi.waitFor(() => expect(report).toHaveBeenCalledWith('useCanvasInteraction.viewport', failure));
  });
});
