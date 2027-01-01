// @vitest-environment jsdom
/** What is under way for one room never reaches another, and the room a file replaced can be brought back for as long as it is kept. */
import { act, cleanup, fireEvent, render, renderHook, screen, waitFor } from '@testing-library/react';
import { useState } from 'react';
import { afterEach, expect, it, vi } from 'vitest';
import { canvasRoomDesignFrom, roomLayoutDesign, type CanvasRoomDesign } from '@builderforce/creation-canvas-contract';
import { exportTwin, readTwinModel, twinOfRoomDesign } from '@builderforce/stage3d/models';
import { GREY_PALETTE, stlFile } from './railFixture';
import { useOpenedOffice } from './useOpenedOffice';
import { ROOM_DESIGNER_LABELS_EN as words, RoomDesignerRail, type RoomPrevious } from './index';

vi.mock('./RoomModelPreview', () => ({ default: () => null }));
afterEach(cleanup);

/** The same piece id in both rooms: only the room tells them apart. */
const roomWithPoster = (layout: 'standup' | 'kitchen'): CanvasRoomDesign => {
    const room = roomLayoutDesign(layout);
    return canvasRoomDesignFrom({ ...room, furniture: [...room.furniture, { id: 'poster-1', kind: 'poster', position: [0, 1.6, -3], yaw: 0, scale: [1, 1, 1] }] });
};
const ROOMS = { a: roomWithPoster('standup'), b: roomWithPoster('kitchen') };
type RoomId = keyof typeof ROOMS;

/** Two rooms as the web board has them, and an upload that ends only when the test says so. */
function twoRooms() {
    let finish: (url: string) => void = () => undefined;
    const upload = vi.fn((_file: File) => new Promise<string | null>((resolve) => { finish = resolve; }));
    const now = { designs: ROOMS, choose: (_id: RoomId): void => undefined };
    const selection = { id: 'poster-1', select: vi.fn() };
    function Host() {
        const [designs, setDesigns] = useState(ROOMS);
        const [active, choose] = useState<RoomId>('a');
        Object.assign(now, { designs, choose });
        return <RoomDesignerRail design={designs[active]} change={(next) => setDesigns((all) => ({ ...all, [active]: next }))} applyPreset={vi.fn()}
            rooms={{ list: [], activeId: active, choose: (id) => choose(id as RoomId) }} selection={selection}
            palette={GREY_PALETTE} labels={words} ports={{ upload, download: vi.fn() }} />;
    }
    render(<Host />);
    return {
        now, upload, selection,
        moveTo: (id: RoomId) => act(() => now.choose(id)),
        finish: () => act(async () => { finish('https://files.example/late'); await new Promise((resolve) => { setTimeout(resolve, 50); }); }),
    };
}
const press = (name: string) => fireEvent.click(screen.getByRole('button', { name }));
const pickFile = (label: string, file: File) => fireEvent.change(screen.getByLabelText(label, { selector: 'input' }), { target: { files: [file] } });
const importFile = async (file: File, then: string) => {
    press(words.uploadModel);
    pickFile(words.uploadModel, file);
    fireEvent.click(await screen.findByRole('button', { name: then }));
};

/** An office with one uploaded model in it, as a file. */
async function officeFile(): Promise<File> {
    const url = 'https://files.example/part.stl';
    const { model, report } = readTwinModel({ data: await stlFile().arrayBuffer(), format: 'stl' }, { id: 'part', name: 'Part' });
    const design = canvasRoomDesignFrom({
        ...roomLayoutDesign('openPlan'),
        furniture: [{ id: 'part-1', kind: 'model', position: [0, 0, 0], yaw: 0, scale: [1, 1, 1], model: { url, format: 'stl', size: report.size } }],
    });
    const { data } = await exportTwin(twinOfRoomDesign(design, { name: 'Office', models: new Map([[url, model]]) }), { palette: GREY_PALETTE });
    return new File([data], 'office.glb');
}

it('regression: a model still uploading when the person moves to another room is placed in neither', async () => {
    const { now, upload, selection, moveTo, finish } = twoRooms();
    await importFile(stlFile(), words.importPlace);
    await waitFor(() => expect(upload).toHaveBeenCalled());
    moveTo('b');
    await finish();
    expect(now.designs).toEqual(ROOMS);
    expect(selection.select).not.toHaveBeenCalled();
});

it('regression: a picture still uploading when the person moves to another room is put on neither room\'s piece', async () => {
    const { now, upload, moveTo, finish } = twoRooms();
    pickFile(words.uploadImage, new File(['png'], 'plan.png', { type: 'image/png' }));
    await waitFor(() => expect(upload).toHaveBeenCalled());
    moveTo('b');
    await finish();
    expect(now.designs).toEqual(ROOMS);
});

it.each(['Back', 'another room'] as const)('regression: "Replace this room" replaces nothing once the person left by %s', async (way) => {
    const { now, upload, moveTo, finish } = twoRooms();
    await importFile(await officeFile(), words.importOffice);
    press(words.importReplaceConfirm);
    await waitFor(() => expect(upload).toHaveBeenCalled());
    if (way === 'Back') press(words.back); else moveTo('b');
    await finish();
    expect(now.designs).toEqual(ROOMS);
    expect(screen.queryByText(words.importOpened)).toBeNull();
});

it('a picture that ends in the room it began in is put on its piece', async () => {
    const { now, upload, finish } = twoRooms();
    pickFile(words.uploadImage, new File(['png'], 'plan.png', { type: 'image/png' }));
    await waitFor(() => expect(upload).toHaveBeenCalled());
    await finish();
    expect(now.designs.a.furniture.find(({ id }) => id === 'poster-1')!.imageUrl).toBe('https://files.example/late');
    expect(now.designs.b).toBe(ROOMS.b);
});

/** The hook over a room and a host that keeps the one before, both outliving it. */
function keptRoom() {
    const store = { design: roomLayoutDesign('standup') as CanvasRoomDesign, before: null as CanvasRoomDesign | null };
    const edit = (change: (design: CanvasRoomDesign) => CanvasRoomDesign) => { store.design = change(store.design); };
    const open = () => renderHook(() => {
        const previous: RoomPrevious = { design: store.before, keep: (design) => { store.before = design; } };
        return useOpenedOffice(store.design, edit, previous);
    });
    return { store, open };
}

it('regression: the room a file replaced can be brought back after the tab was closed and the new room was changed', () => {
    const { store, open } = keptRoom();
    const first = open();
    act(() => first.result.current.take(roomLayoutDesign('kitchen'), 2));
    first.rerender();
    expect(first.result.current.notice).toEqual({ fresh: true, dropped: 2 });
    first.unmount();

    const changed = { ...store.design, sky: '#123456' };
    store.design = changed;
    const second = open();
    expect(second.result.current.notice).toEqual({ fresh: false, dropped: 0 });
    act(() => second.result.current.undo());
    expect(store.design).toEqual(roomLayoutDesign('standup'));
    // What was changed since is kept in its place: Undo loses nothing.
    expect(store.before).toBe(changed);
    second.rerender();
    act(() => second.result.current.forget!());
    second.rerender();
    expect(second.result.current.notice).toBeNull();
});

it('regression: a room design that is uploaded keeps the room it replaces, and Undo brings that one back', async () => {
    const { now } = twoRooms();
    const design = new File([JSON.stringify(roomLayoutDesign('boardroom'))], 'board.room.json', { type: 'application/json' });
    pickFile(words.uploadDesign, design);
    await screen.findByText(words.importOpened);
    expect(now.designs.a.layout).toBe('boardroom');
    press(words.undo);
    expect(now.designs).toEqual(ROOMS);
});

it('regression: a kept room that a newer version wrote is not offered, as it could not be stored again', () => {
    const { store, open } = keptRoom();
    store.before = { ...roomLayoutDesign('kitchen'), schemaVersion: 99 };
    const { result } = open();
    expect(result.current.notice).toBeNull();
    act(() => result.current.undo());
    expect(store.design).toEqual(roomLayoutDesign('standup'));
    expect(store.before.schemaVersion).toBe(99);
});

it('Undo straight after the opening keeps nothing: there is nothing to lose', () => {
    const { store, open } = keptRoom();
    const { result, rerender } = open();
    act(() => result.current.take(roomLayoutDesign('kitchen'), 0));
    rerender();
    act(() => result.current.undo());
    expect(store).toEqual({ design: roomLayoutDesign('standup'), before: null });
});
