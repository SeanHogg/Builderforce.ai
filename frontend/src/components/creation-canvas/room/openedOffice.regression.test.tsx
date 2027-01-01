/** An office opened from a file is a room of its own: no other room of the session is written, and each can be chosen again at any time. */
import { useState } from 'react';
import { act, fireEvent, render, screen } from '@testing-library/react';
import { expect, it, vi } from 'vitest';
import { roomLayoutDesign, type CanvasRoomDesign } from '@builderforce/creation-canvas-contract';
import { activeRoomDesign, roomDesignObjectsOf } from '@/lib/canvas/roomDesigns';
import { CanvasBoardBridgeProvider } from '../canvasBoardBridge';
import { BoardWorldRoomProvider, useBoardWorldRoom } from './boardWorldRoom';
import type { RoomDesignState } from './useRoomDesign';
import { WorldRoomDesignTab } from './WorldRoomDesignTab';

vi.mock('@/lib/useTheme', () => ({ useTheme: () => ({ theme: 'dark' }) }));
vi.mock('@builderforce/stage3d/palette', () => {
  const grey = new Proxy({}, { get: () => '#808080' });
  return { useRoomPalette: () => grey };
});
vi.mock('../../../../../packages/knowledge-graph-view/src/roomDesigner/RoomModelPreview', () => ({ default: () => null }));
vi.mock('../chrome/canvasSessionContext', () => ({ useCanvasSessionFacts: () => ({ canEdit: true }) }));
vi.mock('../canvasActionsContext', () => ({ useCanvasActionGroup: () => ({ openPublishPanel: vi.fn() }) }));
vi.mock('@/lib/canvasMediaStore', () => ({ uploadCanvasFile: vi.fn(), readCanvasMediaBytes: vi.fn() }));
vi.mock('@/lib/sessionAgents/roomBindingLists', () => ({ loadRoomBindingLists: vi.fn(async () => ({ choices: {} })) }));

interface BoardObject { id: string; data: Record<string, unknown> }
const roomObject = (design: CanvasRoomDesign, activatedAt = '2026-12-01T00:00:00.000Z'): BoardObject =>
  ({ id: 'room-1', data: { kind: 'room', title: 'HQ', roomDesign: design, roomLayout: design.layout, activatedAt } });

/** A session's board: it outlives the tab, and remembers what it held before each edit, as the board's own Undo does. */
function openBoard(...first: BoardObject[]) {
  const board = { objects: first, steps: [] as BoardObject[][], room: undefined as unknown as RoomDesignState, set: (_next: BoardObject[]): void => undefined, tab: (_open: boolean): void => undefined };
  const edit = (next: BoardObject[]) => { board.steps.push(board.objects); board.set(next); };
  const edits = {
    add: (kind: string, fields: object) => { const id = `added-${board.steps.length}`; edit([...board.objects, { id, data: { kind, ...fields } }]); return id; },
    patch: (id: string, fields: object) => edit(board.objects.map((object) => (object.id === id ? { ...object, data: { ...object.data, ...fields } } : object))),
    remove: (ids: readonly string[]) => edit(board.objects.filter(({ id }) => !ids.includes(id))),
  };
  function World() {
    const room = useBoardWorldRoom();
    board.room = room.state;
    return <BoardWorldRoomProvider value={room} places={[]} nodes={[]}><WorldRoomDesignTab /></BoardWorldRoomProvider>;
  }
  function Board() {
    const [objects, show] = useState(first);
    const [tab, setTab] = useState(true);
    board.set = (next) => { board.objects = next; show(next); };
    board.tab = setTab;
    return <CanvasBoardBridgeProvider value={{ sessionId: 's1', persistence: 'local', objects, edits, agentNodes: [] } as never}>{tab && <World />}</CanvasBoardBridgeProvider>;
  }
  render(<Board />);
  return {
    board,
    active: () => activeRoomDesign(roomDesignObjectsOf(board.objects))!,
    /** Close the tab, and open it again. */
    reopen: () => { act(() => board.tab(false)); act(() => board.tab(true)); },
  };
}
/** The words are their catalog keys. */
const key = (name: string) => new RegExp(`\\.${name}$`);
const press = (name: string) => fireEvent.click(screen.getByRole('button', { name: key(name) }));
const openFile = async (layout: 'kitchen' | 'boardroom', name = `${layout}.room.json`) => {
  fireEvent.change(screen.getByLabelText(key('uploadDesign'), { selector: 'input' }), { target: { files: [new File([JSON.stringify(roomLayoutDesign(layout))], name)] } });
  await screen.findByText(key('importOpened'));
};

it('regression: the room before it is there as it was after the tab was closed and the new room was changed, and can be chosen', async () => {
  const before = roomObject(roomLayoutDesign('standup'));
  const { board, active, reopen } = openBoard(before);
  await openFile('kitchen', 'Paris office.room.json');
  expect(screen.getByText(key('importBefore'))).toBeTruthy();
  expect(active()).toMatchObject({ title: 'Paris office', layout: 'kitchen' });

  fireEvent.click(screen.getByTestId('room-add-plant'));
  const changed = active();
  reopen();
  expect(screen.queryByText(key('importOpened'))).toBeNull();
  expect(board.objects[0]).toBe(before);

  press('meetHere');
  expect(active()).toMatchObject({ id: 'room-1', design: before.data.roomDesign });
  // Nothing of the new room is lost by going back.
  expect(roomDesignObjectsOf(board.objects).find(({ id }) => id === changed.id)!.design).toEqual(changed.design);
});

it('regression: a room that a newer version wrote is no hindrance, and stays in the list unchanged', async () => {
  const before = roomObject({ ...roomLayoutDesign('standup'), schemaVersion: 99 });
  const { board, active, reopen } = openBoard(before);
  expect(screen.getByTestId('room-designer-newer')).toBeTruthy();
  await openFile('kitchen');
  expect(active().layout).toBe('kitchen');
  reopen();
  expect(board.objects[0]).toBe(before);
  press('meetHere');
  expect(active().design.schemaVersion).toBe(99);
});

it('regression: Undo straight after the opening leaves the board as it was, with no copy of a room anywhere', async () => {
  const before = [roomObject(roomLayoutDesign('standup')), { id: 'plan', data: { kind: 'document', title: 'Plan' } }];
  const { board, active } = openBoard(...before);
  await openFile('kitchen');
  press('undo');
  expect(board.objects).toEqual(before);
  expect(board.objects[0]).toBe(before[0]);
  expect(active().id).toBe('room-1');
  expect(screen.queryByText(key('importOpened'))).toBeNull();
});

it('regression: it opens all the same when the person goes to another room while the file is still being read', async () => {
  const rooms = [roomObject(roomLayoutDesign('standup')), { ...roomObject(roomLayoutDesign('boardroom'), '2026-11-01T00:00:00.000Z'), id: 'room-2' }];
  const { board, active } = openBoard(...rooms);
  let read: (text: string) => void = () => undefined;
  const file = Object.assign(new File([''], 'Paris office.room.json'), { text: () => new Promise<string>((resolve) => { read = resolve; }) });
  fireEvent.change(screen.getByLabelText(key('uploadDesign'), { selector: 'input' }), { target: { files: [file] } });
  press('meetHere');
  expect(active().id).toBe('room-2');
  const chosen = board.objects;
  await act(async () => { read(JSON.stringify(roomLayoutDesign('kitchen'))); await Promise.resolve(); });
  await screen.findByText(key('importOpened'));
  expect(active()).toMatchObject({ title: 'Paris office', layout: 'kitchen' });
  // Neither the room it began in nor the one on show is written over.
  expect(board.objects.slice(0, 2)).toEqual(chosen);
  expect(screen.queryByRole('alert')).toBeNull();
});

it('regression: the opening is one edit of the board, so one step back takes it away', async () => {
  const before = roomObject(roomLayoutDesign('standup'));
  const { board } = openBoard(before);
  await openFile('kitchen');
  expect(board.steps).toEqual([[before]]);
  act(() => board.set(board.steps.pop()!));
  expect(screen.queryByText(key('importOpened'))).toBeNull();
  expect(board.room.active!.id).toBe('room-1');
});

it('regression: in a session without a room of its own it becomes the first, and Undo goes back to none', async () => {
  const { board } = openBoard();
  await openFile('boardroom');
  expect(roomDesignObjectsOf(board.objects).map(({ title, layout }) => [title, layout])).toEqual([['boardroom', 'boardroom']]);
  // There was no room in the list before.
  expect(screen.queryByText(key('importBefore'))).toBeNull();
  press('undo');
  expect(board.objects).toEqual([]);
});

it('regression: it is the room in use, also when the one before was chosen on a device whose clock is ahead', async () => {
  const { active } = openBoard(roomObject(roomLayoutDesign('standup'), '2099-01-01T00:00:00.000Z'));
  await openFile('kitchen');
  expect(active().layout).toBe('kitchen');
});

it('without a name in the file it is called what its layout is called', () => {
  const { board, active } = openBoard(roomObject(roomLayoutDesign('standup')));
  act(() => { board.room.open!(roomLayoutDesign('boardroom'), ''); });
  expect(active().title).toMatch(key('layout.boardroom'));
});
