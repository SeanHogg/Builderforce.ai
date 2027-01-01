// @vitest-environment jsdom
/**
 * The VS Code World's HQ room: the ONE Room designer the web canvas shows, with the editor's ports. The design is read from and
 * written to `.builderforce/hq.room.json` through the `agentWorld.room.*` frames; Download / Upload / Sell are host messages.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, renderHook, screen } from './reactHarness.test-util';
import { roomLayoutDesign } from '@builderforce/creation-canvas-contract';
import { ROOM_DESIGNER_LABELS_EN } from '@builderforce/knowledge-graph-view/room-designer';

const host = vi.hoisted(() => ({
  posts: [] as Array<{ type: string; payload?: Record<string, unknown> }>,
  requests: [] as Array<{ type: string; payload?: Record<string, unknown> }>,
  answer: (_type: string, _payload?: Record<string, unknown>): unknown => ({ design: null }),
}));
vi.mock('../bridge/bridgeTransport', () => ({
  post: vi.fn((type: string, payload?: Record<string, unknown>) => { host.posts.push({ type, ...(payload && { payload }) }); }),
  request: vi.fn(async (type: string, payload?: Record<string, unknown>) => {
    host.requests.push({ type, ...(payload && { payload }) });
    return host.answer(type, payload);
  }),
}));
// jsdom has no WebGL: the import page's preview is the one part left out.
vi.mock('../../../../../packages/knowledge-graph-view/src/roomDesigner/RoomModelPreview', () => ({ default: () => null }));
vi.mock('@builderforce/stage3d/palette', () => ({ useRoomPalette: () => ({ floor: '#202020', wall: '#303030', table: '#404040' }) }));

import { useWorldRoom, WORLD_ROOM_WRITE_MS } from './useWorldRoom';
import { VSCODE_ROOM_PORTS, WorldRoomTab } from './WorldRoomTab';

const kitchen = roomLayoutDesign('kitchen');
const writes = () => host.requests.filter((p) => p.type === 'agentWorld.room.write');
const pieceName = (kind: string) => kind;
/** Every answer that follows from the last one has arrived, on any clock. */
const settled = async () => { for (let turn = 0; turn < 20; turn++) await Promise.resolve(); };

beforeEach(() => {
  host.posts = [];
  host.requests = [];
  host.answer = (type) => (type === 'agentWorld.room.read' ? { design: kitchen } : { design: null });
});
afterEach(() => { cleanup(); vi.useRealTimers(); });

describe('useWorldRoom', () => {
  it('loads the room from .builderforce/hq.room.json through the read frame', async () => {
    const { result } = renderHook(() => useWorldRoom(pieceName));
    await act(async () => {});
    expect(host.requests[0]!.type).toBe('agentWorld.room.read');
    expect(result.current.design.layout).toBe('kitchen');
    expect(result.current.room.design).toBe(result.current.design);
  });

  it('writes the room back once an edit settles, not on every step of a drag', async () => {
    const { result } = renderHook(() => useWorldRoom(pieceName));
    await act(async () => {});
    vi.useFakeTimers();
    act(() => { result.current.change(roomLayoutDesign('boardroom')); });
    act(() => { result.current.applyPreset('openPlan'); });
    expect(writes()).toHaveLength(0);
    act(() => { vi.advanceTimersByTime(WORLD_ROOM_WRITE_MS); });
    expect(writes()).toHaveLength(1);
    expect((writes()[0]!.payload!.design as { layout: string }).layout).toBe('openPlan');
  });

  it('regression: an edit before the stored room arrived never overwrites the file with the default room', async () => {
    let answerRead: (value: unknown) => void = () => {};
    host.answer = () => new Promise((resolve) => { answerRead = resolve; });
    const { result, unmount } = renderHook(() => useWorldRoom(pieceName));
    act(() => { result.current.change(roomLayoutDesign('boardroom')); });
    unmount();
    expect(writes()).toHaveLength(0);
    answerRead({ design: kitchen });
  });

  it('regression: an edit made while the stored room was still being read is dropped, never written over it', async () => {
    let answerRead: (value: unknown) => void = () => {};
    host.answer = () => new Promise((resolve) => { answerRead = resolve; });
    const { result } = renderHook(() => useWorldRoom(pieceName));
    expect(result.current.room.onChange).toBeUndefined();
    act(() => { result.current.previous.keep(result.current.design); result.current.change(roomLayoutDesign('boardroom')); });
    vi.useFakeTimers();
    await act(async () => { answerRead({ design: kitchen }); await settled(); });
    expect(result.current.design.layout).toBe('kitchen');
    expect(result.current.room.onChange).toBeTypeOf('function');
    act(() => { vi.advanceTimersByTime(WORLD_ROOM_WRITE_MS); });
    expect(writes()).toHaveLength(0);
  });

  it('regression: a stored room that could not be read leaves nothing to change, so nothing is written over it', async () => {
    const warned = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    try {
      host.answer = () => Promise.reject(new Error('hq.room.v3.json is not a room design.'));
      const { result, unmount } = renderHook(() => useWorldRoom(pieceName));
      await act(settled);
      expect(result.current.unavailable).toEqual({ message: 'hq.room.v3.json is not a room design.' });
      expect(result.current.room.onChange).toBeUndefined();
      act(() => { result.current.change(roomLayoutDesign('boardroom')); result.current.applyPreset('openPlan'); });
      unmount();
      expect(writes()).toHaveLength(0);
    } finally { warned.mockRestore(); }
  });

  it('regression: when the host kept a room from somewhere else, that one is read and shown, and the edits of the old one end there', async () => {
    const { result } = renderHook(() => useWorldRoom(pieceName));
    await act(async () => {});
    vi.useFakeTimers();
    let answerWrite: (value: unknown) => void = () => {};
    host.answer = (type) => (type === 'agentWorld.room.write' ? new Promise((resolve) => { answerWrite = resolve; }) : { design: roomLayoutDesign('openPlan') });
    act(() => { result.current.change(roomLayoutDesign('boardroom')); });
    act(() => { vi.advanceTimersByTime(WORLD_ROOM_WRITE_MS); });
    // A further edit is waiting when the answer comes.
    act(() => { result.current.applyPreset('standup'); });
    await act(async () => { answerWrite({ reload: true }); await settled(); });
    expect(result.current.design.layout).toBe('openPlan');
    expect(result.current.unavailable).toBeNull();
    act(() => { vi.advanceTimersByTime(WORLD_ROOM_WRITE_MS); });
    expect(writes()).toHaveLength(1);
    act(() => { result.current.applyPreset('kitchen'); });
    act(() => { vi.advanceTimersByTime(WORLD_ROOM_WRITE_MS); });
    expect(writes()).toHaveLength(2);
  });

  describe('an edit the host refused', () => {
    const wide = { ...kitchen, floor: { ...kitchen.floor, width: 30 } };
    const tall = { ...kitchen, wall: { ...kitchen.wall, height: 5 } };
    const sent = () => writes().map(({ payload }) => payload!.design as typeof kitchen);
    /** The floor is made wider while the walls were made higher somewhere else. */
    async function refused() {
      let found: typeof kitchen = kitchen;
      let reload = true;
      let last = kitchen;
      // The host compares an edit with the room it last read, and hands it back with the next one.
      host.answer = (type, payload) => {
        if (type === 'agentWorld.room.write') return { reload };
        const on = last;
        last = found;
        return { design: found, ...(payload?.made ? { unsaved: { on, made: payload.made } } : {}) };
      };
      const { result } = renderHook(() => useWorldRoom(pieceName));
      await act(async () => {});
      vi.useFakeTimers();
      const save = () => act(async () => { vi.advanceTimersByTime(WORLD_ROOM_WRITE_MS); await settled(); });
      found = tall;
      act(() => { result.current.change(wide); });
      await save();
      return { result, save, next: (room: typeof kitchen, again: boolean) => { found = room; reload = again; } };
    }

    it('regression: is kept beside the room that is shown, and made again on it when the person says so', async () => {
      const { result, save, next } = await refused();
      expect(result.current.design).toMatchObject({ floor: { width: kitchen.floor.width }, wall: { height: 5 } });
      await save();
      expect(sent()).toHaveLength(1);
      next(tall, false);
      act(() => { result.current.refused!.apply(); });
      expect(result.current.refused).toBeNull();
      expect(result.current.design).toMatchObject({ floor: { width: 30 }, wall: { height: 5 } });
      await save();
      expect(sent()).toHaveLength(2);
      expect(sent()[1]).toMatchObject({ floor: { width: 30 }, wall: { height: 5 } });
      expect(result.current.refused).toBeNull();
    });

    it('regression: refused a second time, it is kept again', async () => {
      const { result, save, next } = await refused();
      next({ ...tall, floor: { ...tall.floor, depth: 20 } }, true);
      act(() => { result.current.refused!.apply(); });
      await save();
      expect(result.current.design.floor).toMatchObject({ width: kitchen.floor.width, depth: 20 });
      act(() => { result.current.refused!.apply(); });
      expect(result.current.design).toMatchObject({ floor: { width: 30, depth: 20 }, wall: { height: 5 } });
    });

    it('regression: goes when it is discarded, and nothing of it is written', async () => {
      const { result, save } = await refused();
      act(() => { result.current.refused!.discard(); });
      await save();
      expect(result.current.refused).toBeNull();
      expect(result.current.design.floor.width).toBe(kitchen.floor.width);
      expect(sent()).toHaveLength(1);
    });
  });

  it('regression: a save sent as the World closes asks the host to keep an edit it cannot save, and the next World offers that edit', async () => {
    const wide = { ...kitchen, floor: { ...kitchen.floor, width: 30 } };
    const first = renderHook(() => useWorldRoom(pieceName));
    await act(async () => {});
    act(() => { first.result.current.change(wide); });
    first.unmount();
    expect(writes().map(({ payload }) => payload)).toEqual([expect.objectContaining({ keep: true, design: expect.objectContaining({ floor: wide.floor }) })]);

    const tall = { ...kitchen, wall: { ...kitchen.wall, height: 5 } };
    host.answer = (type) => (type === 'agentWorld.room.write' ? { reload: false } : { design: tall, unsaved: { on: kitchen, made: wide } });
    const { result } = renderHook(() => useWorldRoom(pieceName));
    await act(async () => {});
    expect(result.current.design.floor.width).toBe(kitchen.floor.width);
    act(() => { result.current.refused!.apply(); });
    expect(result.current.design).toMatchObject({ floor: { width: 30 }, wall: { height: 5 } });
    expect(result.current.refused).toBeNull();
  });

  it('regression: an applied edit is sent at once and marked, and nothing tells the host to forget it; a discarded one is forgotten and the next is offered', async () => {
    const wide = { ...kitchen, floor: { ...kitchen.floor, width: 30 } };
    const tall = { ...kitchen, wall: { ...kitchen.wall, height: 5 } };
    const kept = (made: typeof kitchen) => ({ unsaved: { on: kitchen, made } });
    host.answer = (type) => (type === 'agentWorld.room.read' ? { design: kitchen, ...kept(wide) } : type === 'agentWorld.room.write' ? { reload: false, ...kept(tall) } : {});
    const { result } = renderHook(() => useWorldRoom(pieceName));
    await act(async () => {});
    vi.useFakeTimers();
    act(() => { result.current.refused!.apply(); });
    // No time has passed.
    expect(writes().map(({ payload }) => payload)).toEqual([expect.objectContaining({ applied: true, keep: true, design: expect.objectContaining({ floor: wide.floor }) })]);
    const forgotten = () => [...host.requests, ...host.posts].filter(({ type }) => type === 'agentWorld.room.forget');
    await act(settled);
    act(() => { vi.advanceTimersByTime(WORLD_ROOM_WRITE_MS); });
    expect([writes().length, forgotten().length]).toEqual([1, 0]);

    expect(result.current.refused).not.toBeNull();
    await act(async () => { result.current.refused!.discard(); await settled(); });
    expect(forgotten()).toHaveLength(1);
    expect(result.current.refused).toBeNull();
    expect(writes()).toHaveLength(1);
  });

  it('regression: the host has an edit at once, before it is written, because a tab that closes can send nothing any more', async () => {
    const { result } = renderHook(() => useWorldRoom(pieceName));
    await act(async () => {});
    vi.useFakeTimers();
    act(() => { result.current.applyPreset('boardroom'); });
    expect(writes()).toHaveLength(0);
    expect(host.posts).toEqual([{ type: 'agentWorld.room.draft', payload: { design: expect.objectContaining({ layout: 'boardroom' }) } }]);
  });

  it('regression: after a refused save the host is given the room on screen, so an earlier save that failed is in the edit too', async () => {
    let reload = false;
    host.answer = (type) => (type === 'agentWorld.room.write' ? { reload } : { design: kitchen });
    const { result } = renderHook(() => useWorldRoom(pieceName));
    await act(async () => {});
    vi.useFakeTimers();
    const save = () => act(async () => { vi.advanceTimersByTime(WORLD_ROOM_WRITE_MS); await settled(); });
    act(() => { result.current.change({ ...kitchen, floor: { ...kitchen.floor, width: 30 } }); });
    await save();
    reload = true;
    act(() => { result.current.change({ ...result.current.design, wall: { ...kitchen.wall, height: 5 } }); });
    await save();
    const reads = host.requests.filter(({ type }) => type === 'agentWorld.room.read');
    expect(reads).toHaveLength(2);
    expect(reads[1]!.payload!.made).toMatchObject({ floor: { width: 30 }, wall: { height: 5 } });
  });

  it('a save that failed for another reason keeps the edit on screen, for the next save to carry', async () => {
    host.answer = (type) => (type === 'agentWorld.room.write' ? { reload: false } : { design: kitchen });
    const { result } = renderHook(() => useWorldRoom(pieceName));
    await act(async () => {});
    vi.useFakeTimers();
    act(() => { result.current.applyPreset('openPlan'); });
    await act(async () => { vi.advanceTimersByTime(WORLD_ROOM_WRITE_MS); await settled(); });
    expect(result.current.design.layout).toBe('openPlan');
    expect(host.requests.filter(({ type }) => type === 'agentWorld.room.read')).toHaveLength(1);
  });

  it('flushes a pending edit when the World closes', async () => {
    const { result, unmount } = renderHook(() => useWorldRoom(pieceName));
    await act(async () => {});
    act(() => { result.current.change(roomLayoutDesign('boardroom')); });
    unmount();
    expect(writes()).toHaveLength(1);
  });

  it('regression: a room a newer version saved is shown and never written, not even by an edit made while it was being read', async () => {
    host.answer = () => ({ design: { ...kitchen, schemaVersion: 99 } });
    const { result, unmount } = renderHook(() => useWorldRoom(pieceName));
    act(() => { result.current.change(roomLayoutDesign('boardroom')); });
    await act(async () => {});
    expect(result.current.design).toMatchObject({ schemaVersion: 99, layout: 'kitchen' });
    expect(result.current.room.onChange).toBeUndefined();
    act(() => { result.current.applyPreset('openPlan'); });
    expect(result.current.design.layout).toBe('kitchen');
    unmount();
    expect(writes()).toHaveLength(0);
  });

  it('regression: the room a file replaced goes to the host with the write that replaces it, once, and is back when the World opens again', async () => {
    const { result, unmount } = renderHook(() => useWorldRoom(pieceName));
    await act(async () => {});
    vi.useFakeTimers();
    const replaced = result.current.design;
    act(() => { result.current.previous.keep(replaced); result.current.change(roomLayoutDesign('boardroom')); });
    act(() => { vi.advanceTimersByTime(WORLD_ROOM_WRITE_MS); });
    act(() => { result.current.applyPreset('openPlan'); });
    act(() => { vi.advanceTimersByTime(WORLD_ROOM_WRITE_MS); });
    expect(writes().map(({ payload }) => [(payload!.design as { layout: string }).layout, payload!.before])).toEqual([['boardroom', replaced], ['openPlan', undefined]]);
    expect(result.current.previous.design).toBe(replaced);
    unmount();
    vi.useRealTimers();

    host.answer = () => ({ design: roomLayoutDesign('openPlan'), before: kitchen });
    const again = renderHook(() => useWorldRoom(pieceName));
    await act(async () => {});
    expect(again.result.current.previous.design?.layout).toBe('kitchen');
  });

  it('hands the World the reader its uploaded models are drawn with', async () => {
    const readModel = vi.fn(async () => new ArrayBuffer(0));
    const { result } = renderHook(() => useWorldRoom(pieceName, readModel));
    await act(async () => {});
    expect(result.current.room.readModel).toBe(readModel);
  });

  it('shares ONE picked piece between the stage and the tab', async () => {
    const { result } = renderHook(() => useWorldRoom(pieceName));
    await act(async () => {});
    act(() => { result.current.room.onPick?.('chair-1'); });
    expect(result.current.selection.id).toBe('chair-1');
    act(() => { result.current.selection.select(null); });
    expect(result.current.room.picked).toBeNull();
  });
});

describe('WorldRoomTab', () => {
  function Tab() {
    const world = useWorldRoom(pieceName);
    return <WorldRoomTab world={world} labels={ROOM_DESIGNER_LABELS_EN} agents={[]} places={[]} />;
  }

  it('regression: an exported model that could not be read is still told to the host, without a file', async () => {
    const read = vi.spyOn(globalThis, 'btoa').mockImplementation(() => { throw new Error('out of memory'); });
    const logged = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    try {
      VSCODE_ROOM_PORTS.saveFile!(new ArrayBuffer(1), 'office.glb');
      await vi.waitFor(() => expect(host.posts).toEqual([{ type: 'agentWorld.room.export', payload: { fileName: 'office.glb' } }]));
      expect(logged).toHaveBeenCalled();
    } finally { read.mockRestore(); logged.mockRestore(); }
  });

  it('regression: while the stored room is read, and when it cannot be, the tab says so and offers nothing to change', async () => {
    const warned = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    try {
      let fail: (error: Error) => void = () => {};
      host.answer = () => new Promise((_resolve, reject) => { fail = reject; });
      render(<Tab />);
      const said = () => screen.getByTestId('room-designer-unavailable').textContent;
      expect(said()).toBe(ROOM_DESIGNER_LABELS_EN.importReading);
      await act(async () => { fail(new Error('hq.room.json is too big to be a room design.')); await settled(); });
      expect(said()).toBe('hq.room.json is too big to be a room design.');
      expect(document.querySelectorAll('button, input, select')).toHaveLength(0);
    } finally { warned.mockRestore(); }
  });

  it('renders the shared Room designer', async () => {
    render(<Tab />);
    await act(async () => {});
    expect(screen.getByTestId('room-designer')).toBeTruthy();
    expect(screen.getByTestId('room-add-sofa')).toBeTruthy();
  });

  it('downloads through the host (its save dialog), named for HQ', async () => {
    render(<Tab />);
    await act(async () => {});
    fireEvent.click(screen.getByRole('button', { name: ROOM_DESIGNER_LABELS_EN.download }));
    const download = host.posts.find((p) => p.type === 'agentWorld.room.download')!;
    expect(download.payload!.fileName).toBe('hq.room.json');
    expect((download.payload!.design as { layout: string }).layout).toBe('kitchen');
  });

  it('uploads a design through the host (its open dialog)', async () => {
    host.answer = (type) => (type === 'agentWorld.room.open' ? { design: roomLayoutDesign('boardroom') } : { design: null });
    render(<Tab />);
    await act(async () => {});
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: ROOM_DESIGNER_LABELS_EN.uploadDesign })); });
    expect(host.requests.some((r) => r.type === 'agentWorld.room.open')).toBe(true);
    expect(screen.getByRole('button', { name: ROOM_DESIGNER_LABELS_EN.layout.boardroom }).getAttribute('aria-pressed')).toBe('true');
  });

  it('stores an uploaded model through the host and places it', async () => {
    host.answer = (type) => (type === 'agentWorld.room.upload' ? { url: 'https://files.example/chair.glb' } : { design: null });
    render(<Tab />);
    await act(async () => {});
    const stl = 'solid part\nfacet normal 0 0 1\nouter loop\nvertex 0 0 0\nvertex 1 2 0\nvertex 0 0 4\nendloop\nendfacet\nendsolid part\n';
    const button = (name: string) => [...document.querySelectorAll<HTMLButtonElement>('button')].find((el) => (el.getAttribute('aria-label') ?? el.textContent) === name);
    /** The engine is loaded and the file read off the render: give both their turns until `name` shows. */
    const shown = async (name: string) => {
      for (let turn = 0; turn < 500 && !button(name); turn++) await act(async () => { await new Promise((resolve) => setTimeout(resolve, 20)); });
      return button(name)!;
    };
    fireEvent.click(screen.getByRole('button', { name: ROOM_DESIGNER_LABELS_EN.uploadModel }));
    fireEvent.change(screen.getByLabelText(ROOM_DESIGNER_LABELS_EN.uploadModel, { selector: 'input' }), { target: { files: [new File([stl], 'chair.stl', { type: 'model/stl' })] } });
    fireEvent.click(await shown(ROOM_DESIGNER_LABELS_EN.importPlace));
    expect(await shown(ROOM_DESIGNER_LABELS_EN.remove)).toBeTruthy();
    const upload = host.requests.find((r) => r.type === 'agentWorld.room.upload')!;
    expect(upload.payload).toMatchObject({ name: 'chair.stl', mime: 'model/stl' });
    expect(atob(upload.payload!.base64 as string)).toBe(stl);
  });

  it('Sell goes to the host, which asks a signed-out person to sign in', async () => {
    render(<Tab />);
    await act(async () => {});
    fireEvent.click(screen.getByRole('button', { name: ROOM_DESIGNER_LABELS_EN.sell }));
    const sell = host.posts.find((p) => p.type === 'agentWorld.room.sell')!;
    expect((sell.payload!.design as { layout: string }).layout).toBe('kitchen');
  });
});
