// @vitest-environment jsdom
/** The office an earlier version kept in the opened folder is offered to the session by name, and only the person's press adds it. */
import { useState } from 'react';
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { canvasRoomDesignFrom, roomLayoutDesign } from '@builderforce/creation-canvas-contract';
import { WorldNoticeRow, type FolderOffice, type HostOffice } from '@builderforce/knowledge-graph-view';
import { activeRoomDesign, roomDesignObjectsOf } from '@/lib/canvas/roomDesigns';
import { CanvasBoardBridgeProvider, type CanvasBoardBridge } from '../canvasBoardBridge';
import { hostOffice } from '../testing/hostWorldPorts';
import { BoardProblemsProvider, useBoardProblemWriters, type BoardProblemWriters } from '../worldBoard/boardProblems';
import { useFolderOffice } from './useFolderOffice';

const kitchen = canvasRoomDesignFrom(roomLayoutDesign('kitchen'));
const boardroom = canvasRoomDesignFrom(roomLayoutDesign('boardroom'));
const room = (id: string, design: object) => ({ id, data: { kind: 'room', title: 'HQ', roomDesign: design } });
type Objects = ReturnType<typeof room>[];
const folderWith = (design: unknown, more: Partial<FolderOffice> = {}): FolderOffice => ({ choices: [{ kind: 'office', design }], unread: [], settled: false, ...more });
const officeOf = (folder: FolderOffice | null) => hostOffice({ readFolder: vi.fn(async () => folder) });

let ids = 0;
/** A session's board in this window. */
function open(office: HostOffice, { objects: first = [] as Objects, settled = true, editable = true, title = 'Launch' } = {}) {
  const shown = { objects: first, set: (_next: Objects): void => undefined, settle: (): void => undefined, problems: undefined as unknown as BoardProblemWriters, unmount: () => undefined as void };
  function Notices() {
    const { world, tab } = useFolderOffice(office);
    shown.problems = useBoardProblemWriters();
    return <><div data-testid="world">{world && <WorldNoticeRow notice={world} />}</div><div data-testid="tab">{tab && <WorldNoticeRow notice={tab} />}</div></>;
  }
  function Board() {
    const [objects, set] = useState(first);
    const [whole, setWhole] = useState(settled);
    Object.assign(shown, { objects, set, settle: () => setWhole(true) });
    const add = (kind: string, fields: object, _near?: unknown, id = `new-${++ids}`) => { set((all) => [...all, { id, data: { kind, ...fields } } as Objects[number]]); return id; };
    const bridge = { sessionId: title, title, persistence: 'server', settled: whole, objects, edits: editable ? { add, patch: vi.fn(), remove: vi.fn() } : null, agentNodes: [] } as unknown as CanvasBoardBridge;
    return <CanvasBoardBridgeProvider value={bridge}><Notices /></CanvasBoardBridgeProvider>;
  }
  shown.unmount = render(<BoardProblemsProvider><Board /></BoardProblemsProvider>).unmount;
  return shown;
}
const wait = () => act(async () => { await new Promise((resolve) => setTimeout(resolve, 0)); });
const button = (where: 'world' | 'tab', id: string) => screen.getByTestId(where).querySelector<HTMLButtonElement>(`[data-action="${id}"]`);
const press = (where: 'world' | 'tab', id: string) => fireEvent.click(button(where, id)!);
const told = (where: 'world' | 'tab') => screen.getByTestId(where).textContent;

beforeEach(() => { vi.spyOn(console, 'error').mockImplementation(() => undefined); vi.spyOn(console, 'warn').mockImplementation(() => undefined); });
afterEach(() => { cleanup(); vi.restoreAllMocks(); });

describe('the offer', () => {
  it('regression: nothing is written without the press, not even into a session without an office', async () => {
    const office = officeOf(folderWith(kitchen));
    const board = open(office);
    await wait();
    expect(board.objects).toEqual([]);
    expect(office.settleFolder).not.toHaveBeenCalled();
    expect(button('world', 'add-office')!.textContent).toContain('Launch');
    expect(button('tab', 'add-office')).not.toBeNull();
  });

  it('regression: the press adds it beside the session\'s own office, in use, without a title of any one language', async () => {
    const board = open(officeOf(folderWith(kitchen)), { objects: [room('theirs', boardroom)] });
    await wait();
    press('world', 'add-office');
    expect(board.objects).toHaveLength(2);
    expect(activeRoomDesign(roomDesignObjectsOf(board.objects))!.design).toEqual(kitchen);
    expect(board.objects[1]!.data.title).toBe('');
    expect(told('world')).toBe('');
  });

  it('regression: the edits that were never saved are taken or left, as the person picks', async () => {
    const board = open(officeOf(folderWith(kitchen, { choices: [{ kind: 'office', design: kitchen }, { kind: 'withEdits', design: boardroom }, { kind: 'before', design: kitchen }] })));
    await wait();
    expect(['add-office', 'add-withEdits', 'add-before', 'not-now'].every((id) => button('world', id))).toBe(true);
    press('world', 'add-withEdits');
    expect(roomDesignObjectsOf(board.objects).map(({ design }) => design)).toEqual([boardroom]);
  });

  it('regression: a board that is still being read is offered nothing yet', async () => {
    const office = officeOf(folderWith(kitchen));
    const board = open(office, { settled: false });
    await wait();
    expect(office.readFolder).not.toHaveBeenCalled();
    act(() => board.settle());
    await wait();
    expect(button('world', 'add-office')).not.toBeNull();
  });

  it('regression: an office added and removed again stays gone, and is a new object when the person asks for it again', async () => {
    const board = open(officeOf(folderWith(kitchen)));
    await wait();
    press('world', 'add-office');
    const [first] = board.objects;
    act(() => board.set([]));
    await wait();
    expect(board.objects).toEqual([]);
    press('tab', 'add-office');
    expect(board.objects).toHaveLength(1);
    expect(board.objects[0]!.id).not.toBe(first!.id);
  });
});

describe('when the folder is settled', () => {
  it('regression: an office that was added is settled once a saved board holds it, also after the World closed', async () => {
    const office = officeOf(folderWith(kitchen));
    const board = open(office);
    await wait();
    press('world', 'add-office');
    const [{ id }] = board.objects as [Objects[number]];
    act(() => board.problems.saved(['another']));
    expect(office.settleFolder).not.toHaveBeenCalled();
    board.unmount();
    board.problems.saved(['another', id]);
    expect(office.settleFolder).toHaveBeenCalledOnce();
  });

  it('regression: reopened after an office that was added was never saved, it is offered again', async () => {
    const office = officeOf(folderWith(kitchen));
    const board = open(office);
    await wait();
    press('world', 'add-office');
    board.unmount();
    const again = open(office);
    await wait();
    expect(again.objects).toEqual([]);
    expect(button('world', 'add-office')).not.toBeNull();
    expect(office.settleFolder).not.toHaveBeenCalled();
  });

  it('regression: "Not now" settles it for the folder; another session finds it in the Room design tab only', async () => {
    const office = officeOf(folderWith(kitchen));
    open(office);
    await wait();
    press('world', 'not-now');
    expect(office.settleFolder).toHaveBeenCalledOnce();
    expect(told('world')).toBe('');
    cleanup();
    const other = open(officeOf(folderWith(kitchen, { settled: true })), { title: 'Other' });
    await wait();
    expect(told('world')).toBe('');
    press('tab', 'add-office');
    expect(other.objects).toHaveLength(1);
  });

  it('regression: a board that was read with that office on it is asked nothing', async () => {
    const office = officeOf(folderWith(kitchen));
    open(office, { objects: [room('theirs', kitchen)] });
    await wait();
    expect(told('world')).toBe('');
    expect(office.settleFolder).toHaveBeenCalledOnce();
  });
});

describe('what cannot be added', () => {
  it('regression: pictures and models that are not the account\'s own are left out, and how many is said', async () => {
    const own = '/api/brain/uploads/1/private/media/a.png';
    const pieces = [
      { kind: 'poster', imageUrl: 'https://elsewhere.test/a.png' }, { kind: 'poster', imageUrl: own }, { kind: 'model', model: { url: 'https://elsewhere.test/a.glb', format: 'glb' } },
    ];
    const furniture = pieces.map((piece, at) => ({ id: `piece-${at}`, position: [0, 1.4, 0], yaw: 0, scale: [1, 1, 1], ...piece }));
    const board = open(officeOf(folderWith({ ...kitchen, furniture })));
    await wait();
    press('world', 'add-office');
    const text = JSON.stringify(board.objects);
    expect(text).toContain(own);
    expect(text).not.toContain('elsewhere.test');
    expect(told('world')).toContain('dropped');
    expect(told('world')).toContain('2');
    press('world', 'dismiss');
    expect(told('world')).toBe('');
  });

  it.each([['is not a room', { furniture: 'none' }, 'notARoom'], ['a newer version saved', { ...kitchen, schemaVersion: 99 }, 'newer']])(
    'regression: a file that %s is told once with its reason, and never added', async (_what, content, reason) => {
      const office = officeOf(folderWith(content));
      const board = open(office);
      await wait();
      expect(told('world')).toContain(reason);
      expect(board.objects).toEqual([]);
      // Not in the next session again.
      expect(office.settleFolder).toHaveBeenCalledOnce();
      press('world', 'dismiss');
      expect(told('world')).toBe('');
      expect(told('tab')).toContain(reason);
    });

  it('regression: a file the host could not read is named beside the offer', async () => {
    open(officeOf(folderWith(kitchen, { unread: [{ file: 'hq.room.before.json', reason: 'cut short' }] })));
    await wait();
    expect(told('world')).toContain('hq.room.before.json');
    expect(told('world')).toContain('cut short');
    expect(button('world', 'add-office')).not.toBeNull();
  });

  it('regression: a folder that could not be asked is told over the World and asked again when wanted', async () => {
    const readFolder = vi.fn(async (): Promise<FolderOffice | null> => folderWith(kitchen)).mockRejectedValueOnce(new Error('no answer'));
    const office = hostOffice({ readFolder });
    open(office);
    await wait();
    expect(told('world')).toContain('no answer');
    expect(office.settleFolder).not.toHaveBeenCalled();
    press('world', 'retry');
    await wait();
    expect(button('world', 'add-office')).not.toBeNull();
  });

  it('regression: somebody who may only look is told so, and can put it away', async () => {
    const office = officeOf(folderWith(kitchen));
    open(office, { editable: false });
    await wait();
    expect(told('world')).toContain('viewer');
    expect(button('world', 'add-office')).toBeNull();
    press('world', 'dismiss');
    expect(told('world')).toBe('');
    expect(office.settleFolder).not.toHaveBeenCalled();
  });
});
