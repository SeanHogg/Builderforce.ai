// @vitest-environment jsdom
/**
 * THE ONE Room design tab, as both hosts drive it: the words come from the host's labels and every way out of the page is a host
 * port, so the web canvas and the VS Code World show the same rail (mockup M:773, M:859, M:3969-3990).
 */
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { useState } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
    CANVAS_ROOM_DESIGN_SCHEMA_VERSION, ROOM_DESIGN_FILE_MAX_BYTES, ROOM_DESIGN_WORLD_SCHEMA_VERSION, roomLayoutDesign, roomPieceStanding,
    type CanvasRoomDesign,
} from '@builderforce/creation-canvas-contract';
import type { RoomPalette } from '@builderforce/stage3d';
import { ROOM_DESIGNER_LABELS_EN, RoomDesignerRail, roomDesignFromUpload, roomFileName, type RoomDesignerLabels, type RoomDesignerPorts } from './index';

import { stlFile } from './railFixture';

// jsdom has no WebGL: the import page's preview is the one part left out.
vi.mock('./RoomModelPreview', () => ({ default: () => null }));

afterEach(cleanup);

/** Open the import page, read the file with the real engine, and ask for it as a piece. */
async function placeFile(file: File): Promise<void> {
    fireEvent.click(screen.getByRole('button', { name: ROOM_DESIGNER_LABELS_EN.uploadModel }));
    fireEvent.change(screen.getByLabelText(ROOM_DESIGNER_LABELS_EN.uploadModel, { selector: 'input' }), { target: { files: [file] } });
    const place = await screen.findByRole('button', { name: ROOM_DESIGNER_LABELS_EN.importPlace });
    await act(async () => { fireEvent.click(place); });
}

const palette = { floor: '#202020', wall: '#303030', table: '#404040' } as unknown as RoomPalette;
const labels: RoomDesignerLabels = { ...ROOM_DESIGNER_LABELS_EN, download: 'HOST download', uploadDesign: 'HOST upload', sell: 'HOST sell', saveFirst: 'HOST save first' };

function ports(over: Partial<RoomDesignerPorts> = {}): RoomDesignerPorts {
    return { upload: vi.fn(async () => 'https://files.example/model.glb'), download: vi.fn(), ...over };
}

function Harness({ initial, initialPicked = null, hostPorts, onChange, onSelect, outside }: {
    initial: CanvasRoomDesign; initialPicked?: string | null; hostPorts: RoomDesignerPorts;
    onChange?: (next: CanvasRoomDesign) => void; onSelect?: (id: string | null) => void;
    /** An edit that does not come from the rail: a drag on the floor, another person. */
    outside?: (design: CanvasRoomDesign) => CanvasRoomDesign;
}) {
    const [design, setDesign] = useState(initial);
    const [picked, setPicked] = useState<string | null>(initialPicked);
    return <>
        {outside && <button type="button" data-testid="outside-edit" onClick={() => setDesign(outside)} />}
        <RoomDesignerRail design={design} title="HQ" palette={palette} labels={labels} ports={hostPorts}
            change={(next) => { onChange?.(next); setDesign(next); }} applyPreset={(layout) => setDesign(roomLayoutDesign(layout))}
            selection={{ id: picked, select: (id) => { onSelect?.(id); setPicked(id); } }} />
    </>;
}

describe('RoomDesignerRail', () => {
    it('shows the host\'s words, not its own', () => {
        render(<Harness initial={roomLayoutDesign('standup')} hostPorts={ports()} />);
        expect(screen.getByRole('button', { name: 'HOST download' })).toBeTruthy();
        expect(screen.getByRole('button', { name: 'HOST upload' })).toBeTruthy();
        expect(screen.getByTestId('room-designer').getAttribute('aria-label')).toBe(ROOM_DESIGNER_LABELS_EN.rail);
    });

    it('downloads through the host port, named for the room', () => {
        const hostPorts = ports();
        const design = roomLayoutDesign('boardroom');
        render(<Harness initial={design} hostPorts={hostPorts} />);
        fireEvent.click(screen.getByRole('button', { name: 'HOST download' }));
        expect(hostPorts.download).toHaveBeenCalledWith(design, 'hq.room.json');
    });

    it('uploads a design through the host\'s own open dialog when it has one', async () => {
        const incoming = roomLayoutDesign('kitchen');
        const onChange = vi.fn();
        render(<Harness initial={roomLayoutDesign('standup')} hostPorts={ports({ openDesign: async () => incoming })} onChange={onChange} />);
        await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'HOST upload' })); });
        expect(onChange).toHaveBeenCalledWith(roomDesignFromUpload(incoming));
    });

    it('says the file is not a room when the host opens something else', async () => {
        render(<Harness initial={roomLayoutDesign('standup')} hostPorts={ports({ openDesign: async () => ({ nope: true }) })} />);
        await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'HOST upload' })); });
        expect(screen.getByRole('alert').textContent).toBe(labels.uploadDesignFailed);
    });

    it('offers Sell only when the host can sell, and calls its port', () => {
        const sell = vi.fn();
        const design = roomLayoutDesign('standup');
        render(<Harness initial={design} hostPorts={ports({ sell })} />);
        fireEvent.click(screen.getByRole('button', { name: 'HOST sell' }));
        expect(sell).toHaveBeenCalledTimes(1);
        expect(sell).toHaveBeenCalledWith(design);
        expect(screen.queryByText('HOST save first')).toBeNull();
    });

    it('says what makes the room sellable when the host cannot sell', () => {
        render(<Harness initial={roomLayoutDesign('standup')} hostPorts={ports()} />);
        expect(screen.getByText('HOST save first')).toBeTruthy();
        expect(screen.queryByRole('button', { name: 'HOST sell' })).toBeNull();
    });

    it('regression: adding a piece picks it in the ONE shared selection', () => {
        const onSelect = vi.fn();
        const onChange = vi.fn();
        render(<Harness initial={roomLayoutDesign('standup')} hostPorts={ports()} onChange={onChange} onSelect={onSelect} />);
        fireEvent.click(screen.getByTestId('room-add-sofa'));
        const added = (onChange.mock.calls[0]![0] as CanvasRoomDesign).furniture.at(-1)!;
        expect(added.kind).toBe('sofa');
        expect(onSelect).toHaveBeenCalledWith(added.id);
        expect(screen.getByRole('button', { name: ROOM_DESIGNER_LABELS_EN.remove })).toBeTruthy();
    });

    it('regression: an unsupported model shows the translated refusal before any upload', async () => {
        const hostPorts = ports();
        render(<Harness initial={roomLayoutDesign('standup')} hostPorts={hostPorts} onChange={vi.fn()} />);
        fireEvent.click(screen.getByRole('button', { name: ROOM_DESIGNER_LABELS_EN.uploadModel }));
        const input = screen.getByLabelText(ROOM_DESIGNER_LABELS_EN.uploadModel, { selector: 'input' });
        fireEvent.change(input, { target: { files: [new File(['text'], 'chair.txt')] } });
        // The import page names the refused file, then says why.
        expect((await screen.findByRole('alert')).textContent).toBe(`chair.txt${ROOM_DESIGNER_LABELS_EN.refusal['unsupported-format']}`);
        expect(hostPorts.upload).not.toHaveBeenCalled();
    });

    it('stores an uploaded model through the host port and places it', async () => {
        const hostPorts = ports();
        const onChange = vi.fn();
        render(<Harness initial={roomLayoutDesign('standup')} hostPorts={hostPorts} onChange={onChange} />);
        const file = stlFile();
        await placeFile(file);
        expect(hostPorts.upload).toHaveBeenCalledWith(file);
        const added = (onChange.mock.calls[0]![0] as CanvasRoomDesign).furniture.at(-1)!;
        expect(added.model).toEqual({ url: 'https://files.example/model.glb', format: 'stl', size: [0.25, 1, 0.5] });
    });

    it('regression: a piece added while a model uploads survives the upload landing', async () => {
        const upload = deferred<string | null>();
        const onChange = vi.fn();
        render(<Harness initial={roomLayoutDesign('standup')} hostPorts={ports({ upload: () => upload.promise })} onChange={onChange}
            outside={(design) => ({ ...design, furniture: [...design.furniture, { id: 'sofa-outside', kind: 'sofa', position: [0, 0, 0], yaw: 0, scale: [1, 1, 1] }] })} />);
        await placeFile(stlFile());
        fireEvent.click(screen.getByTestId('outside-edit'));
        await act(async () => { upload.resolve('https://files.example/late.glb'); await upload.promise; });
        const last = onChange.mock.calls.at(-1)![0] as CanvasRoomDesign;
        expect(last.furniture.some((item) => item.kind === 'sofa')).toBe(true);
        expect(last.furniture.some((item) => item.model?.url === 'https://files.example/late.glb')).toBe(true);
    });

    it('regression: going back while a model uploads drops the model and keeps what was added since', async () => {
        const upload = deferred<string | null>();
        const onChange = vi.fn();
        render(<Harness initial={roomLayoutDesign('standup')} hostPorts={ports({ upload: () => upload.promise })} onChange={onChange} />);
        await placeFile(stlFile());
        fireEvent.click(screen.getByRole('button', { name: ROOM_DESIGNER_LABELS_EN.back }));
        fireEvent.click(screen.getByTestId('room-add-sofa'));
        await act(async () => { upload.resolve('https://files.example/late.glb'); await upload.promise; });
        const last = onChange.mock.calls.at(-1)![0] as CanvasRoomDesign;
        expect(last.furniture.some((item) => item.kind === 'sofa')).toBe(true);
        expect(last.furniture.some((item) => item.model?.url === 'https://files.example/late.glb')).toBe(false);
    });

    it('regression: a colour changed while a picture uploads survives the picture landing', async () => {
        const upload = deferred<string | null>();
        const onChange = vi.fn();
        render(<Harness initial={roomLayoutDesign('standup')} hostPorts={ports({ upload: () => upload.promise })} onChange={onChange} />);
        fireEvent.click(screen.getByTestId('room-add-poster'));
        const file = new File(['png'], 'logo.png', { type: 'image/png' });
        await act(async () => { fireEvent.change(screen.getByLabelText(ROOM_DESIGNER_LABELS_EN.uploadImage, { selector: 'input' }), { target: { files: [file] } }); });
        fireEvent.change(screen.getByLabelText(ROOM_DESIGNER_LABELS_EN.color, { selector: 'input' }), { target: { value: '#ff0000' } });
        await act(async () => { upload.resolve('https://files.example/logo.png'); await upload.promise; });
        const poster = (onChange.mock.calls.at(-1)![0] as CanvasRoomDesign).furniture.find((item) => item.kind === 'poster')!;
        expect(poster.color).toBe('#ff0000');
        expect(poster.imageUrl).toBe('https://files.example/logo.png');
    });

    it('regression: removing the last piece standing outside HQ writes a v1 room again', () => {
        const base = roomLayoutDesign('standup');
        const outside: CanvasRoomDesign = {
            ...base, schemaVersion: ROOM_DESIGN_WORLD_SCHEMA_VERSION,
            furniture: [...base.furniture, { id: 'out', kind: 'sofa', position: [base.floor.width, 0, 0], yaw: 0, scale: [1, 1, 1] }],
        };
        const onChange = vi.fn();
        render(<Harness initial={outside} initialPicked="out" hostPorts={ports()} onChange={onChange} />);
        fireEvent.click(screen.getByRole('button', { name: ROOM_DESIGNER_LABELS_EN.remove }));
        const last = onChange.mock.calls.at(-1)![0] as CanvasRoomDesign;
        expect(last.furniture.some((item) => item.id === 'out')).toBe(false);
        expect(last.schemaVersion).toBe(CANVAS_ROOM_DESIGN_SCHEMA_VERSION);
    });
});

describe('RoomDesignerRail — files and the floor', () => {
    it('regression: a design file bigger than any room is refused before it is read', async () => {
        const onChange = vi.fn();
        render(<Harness initial={roomLayoutDesign('standup')} hostPorts={ports()} onChange={onChange} />);
        const file = new File([JSON.stringify(roomLayoutDesign('kitchen'))], 'huge.room.json', { type: 'application/json' });
        Object.defineProperty(file, 'size', { value: ROOM_DESIGN_FILE_MAX_BYTES + 1 });
        const text = vi.spyOn(file, 'text');
        await act(async () => { fireEvent.change(screen.getByLabelText(labels.uploadDesign, { selector: 'input' }), { target: { files: [file] } }); });
        expect(screen.getByRole('alert').textContent).toBe(labels.uploadDesignTooBig);
        expect(text).not.toHaveBeenCalled();
        expect(onChange).not.toHaveBeenCalled();
    });

    it('regression: an uploaded {} is not a room', async () => {
        render(<Harness initial={roomLayoutDesign('standup')} hostPorts={ports({ openDesign: async () => ({}) })} />);
        await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'HOST upload' })); });
        expect(screen.getByRole('alert').textContent).toBe(labels.uploadDesignFailed);
    });

    it('regression: growing the floor under a piece standing outside HQ keeps it outside, never through the wall', () => {
        const base = roomLayoutDesign('standup');
        const x = base.floor.width / 2 + 1.5;
        const outside: CanvasRoomDesign = {
            ...base, schemaVersion: ROOM_DESIGN_WORLD_SCHEMA_VERSION,
            furniture: [...base.furniture, { id: 'out', kind: 'sofa', position: [x, 0, 0], yaw: 0, scale: [1, 1, 1] }],
        };
        const onChange = vi.fn();
        render(<Harness initial={outside} hostPorts={ports()} onChange={onChange} />);
        fireEvent.change(screen.getByLabelText(ROOM_DESIGNER_LABELS_EN.floorWidth), { target: { value: String(base.floor.width + 4) } });
        const last = onChange.mock.calls.at(-1)![0] as CanvasRoomDesign;
        expect(last.floor.width).toBe(base.floor.width + 4);
        expect(roomPieceStanding(last, last.furniture.find((item) => item.id === 'out')!)).toBe('world');
        expect(last.schemaVersion).toBe(ROOM_DESIGN_WORLD_SCHEMA_VERSION);
    });
});

describe('RoomDesignerRail — a room a newer version saved', () => {
    const newer: CanvasRoomDesign = { ...roomLayoutDesign('kitchen'), schemaVersion: 99 };

    it('regression: is shown with nothing that could change it', () => {
        render(<Harness initial={newer} hostPorts={ports()} />);
        expect(screen.getByTestId('room-designer-newer').textContent).toBe(labels.newerVersion);
        expect(screen.queryByTestId('room-add-sofa')).toBeNull();
        expect(screen.queryByRole('button', { name: 'HOST download' })).toBeNull();
    });

    it('regression: is not taken over this room by an upload', async () => {
        const onChange = vi.fn();
        render(<Harness initial={roomLayoutDesign('standup')} hostPorts={ports({ openDesign: async () => newer })} onChange={onChange} />);
        await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'HOST upload' })); });
        expect(screen.getByRole('alert').textContent).toBe(labels.newerVersion);
        expect(onChange).not.toHaveBeenCalled();
    });
});

function deferred<T>() {
    let resolve!: (value: T) => void;
    const promise = new Promise<T>((done) => { resolve = done; });
    return { promise, resolve };
}

describe('roomFileName', () => {
    it('names a room\'s download after it', () => {
        expect(roomFileName('Board Room #2')).toBe('board-room-2.room.json');
        expect(roomFileName('')).toBe('room.room.json');
    });
});
