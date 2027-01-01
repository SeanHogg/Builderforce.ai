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
const writes = () => host.posts.filter((p) => p.type === 'agentWorld.room.write');
const pieceName = (kind: string) => kind;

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

  it('regression: an edit made while the stored room was still being read is kept, and written, not overwritten by the late read', async () => {
    let answerRead: (value: unknown) => void = () => {};
    host.answer = () => new Promise((resolve) => { answerRead = resolve; });
    const { result } = renderHook(() => useWorldRoom(pieceName));
    act(() => { result.current.change(roomLayoutDesign('boardroom')); });
    vi.useFakeTimers();
    await act(async () => { answerRead({ design: kitchen }); });
    expect(result.current.design.layout).toBe('boardroom');
    act(() => { vi.advanceTimersByTime(WORLD_ROOM_WRITE_MS); });
    expect(writes()).toHaveLength(1);
    expect((writes()[0]!.payload!.design as { layout: string }).layout).toBe('boardroom');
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
