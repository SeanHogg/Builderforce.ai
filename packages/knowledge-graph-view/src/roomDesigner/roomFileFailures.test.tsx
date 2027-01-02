// @vitest-environment jsdom
/** What a person is told when a file is too big, cannot be stored or read, or the host can save none: and that the room stays as it was. */
import { render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { canvasRoomDesignFrom, roomLayoutDesign, type CanvasRoomDesign } from '@builderforce/creation-canvas-contract';
import { MODEL_LIMITS, type ModelRefusal } from '@builderforce/stage3d/models';
import { building, piece as made } from './buildingFixture';
import { GREY_PALETTE, stlFile } from './railFixture';
import { button, chooseFile, importFile, isOff, openRail, press } from './railDriver.test-util';
import { refusalText } from './roomWords';
import { ROOM_DESIGNER_LABELS_EN as words, RoomDesignerRail, UploadNeedsAccount, type RoomDesignerPorts } from './index';

vi.mock('./RoomModelPreview', () => ({ default: () => null }));

// A failure is reported to the console as well as to the person.
beforeEach(() => { vi.spyOn(console, 'error').mockImplementation(() => undefined); });
afterEach(() => { vi.restoreAllMocks(); });

type Upload = RoomDesignerPorts['upload'];
const MEGABYTE = 1024 * 1024;
const room = roomLayoutDesign('standup');
const alertText = async () => (await screen.findByRole('alert')).textContent;

describe('a 3D file', () => {
    it('over the limit is refused with both sizes before it is read, and the next one is not', async () => {
        const upload = vi.fn<Upload>(async () => null);
        const { now } = openRail(room, { ports: { upload } });
        const huge = stlFile('tower.stl');
        Object.defineProperty(huge, 'size', { value: 51 * MEGABYTE });
        const read = vi.spyOn(huge, 'arrayBuffer');
        importFile(huge);
        expect(await alertText()).toBe('tower.stlThis file is 51 MB. A model may be at most 50 MB.');
        expect(read).not.toHaveBeenCalled();
        expect(upload).not.toHaveBeenCalled();
        expect(now().design).toBe(room);

        chooseFile(words.uploadModel, stlFile());
        await screen.findByRole('button', { name: words.importPlace });
        expect(screen.queryByRole('alert')).toBeNull();
    });

    it.each<[string, () => Promise<null>]>([
        ['could not be stored', async () => null],
        ['broke off while it was sent', async () => { throw new Error('offline'); }],
    ])('that %s is placed nowhere, and can be tried again', async (_what, fail) => {
        const upload = vi.fn<Upload>(async () => 'https://files.example/part.stl').mockImplementationOnce(fail);
        const { now } = openRail(room, { ports: { upload } });
        importFile(stlFile());
        await screen.findByRole('button', { name: words.importPlace });
        press(words.importPlace);
        expect(await alertText()).toBe(words.uploadFailed);
        expect(now().design).toBe(room);
        await waitFor(() => expect(isOff(button(words.importPlace))).toBe(false));
        press(words.importPlace);
        await waitFor(() => expect(now().design.furniture.at(-1)!.model?.url).toBe('https://files.example/part.stl'));
    });

    it('regression: of a flat shape becomes one more piece in one change, is selected, and the person is told so', async () => {
        const change = vi.fn();
        const select = vi.fn();
        const rail = (design: CanvasRoomDesign, id: string | null) => <RoomDesignerRail design={design} change={change} applyPreset={vi.fn()} selection={{ id, select }}
            palette={GREY_PALETTE} labels={words} ports={{ upload: async () => 'https://files.example/flat.obj', download: vi.fn() }} />;
        const { rerender } = render(rail(room, null));
        importFile(new File(['v 0 0 0\nv 1 0 0\nv 0 1 0\nf 1 2 3\n'], 'flat.obj'));
        await screen.findByRole('button', { name: words.importPlace });
        press(words.importPlace);
        await waitFor(() => expect(change).toHaveBeenCalledTimes(1));
        const next = change.mock.calls[0]![0] as CanvasRoomDesign;
        const placed = next.furniture.at(-1)!;
        expect(next.furniture).toHaveLength(room.furniture.length + 1);
        expect(placed).toMatchObject({ kind: 'model', model: { url: 'https://files.example/flat.obj', format: 'obj' } });
        // A side of nothing is as thin as the room can hold.
        expect(Math.min(...placed.model!.size!)).toBe(0.001);
        expect(select).toHaveBeenLastCalledWith(placed.id);

        rerender(rail(next, placed.id));
        expect((await screen.findByText(words.importPlaced)).getAttribute('role')).toBe('status');
        expect(screen.queryByRole('button', { name: words.importPlace })).toBeNull();
        expect(change).toHaveBeenCalledTimes(1);
        // It was about that piece: with another one selected there is nothing to say.
        rerender(rail(next, next.furniture[0]!.id));
        expect(screen.queryByText(words.importPlaced)).toBeNull();
    });

    it('regression: of a guest is not placed: the page says what it needs, and brings that into view', async () => {
        const scrolled = vi.fn();
        const before = Element.prototype.scrollIntoView;
        Element.prototype.scrollIntoView = function (this: Element) { scrolled(this.textContent); };
        try {
            const { now } = openRail(room, { ports: { upload: async () => { throw new UploadNeedsAccount(); } } });
            importFile(stlFile());
            await screen.findByRole('button', { name: words.importPlace });
            press(words.importPlace);
            expect(await alertText()).toBe(words.uploadNeedsAccount);
            expect(scrolled).toHaveBeenCalledWith(words.uploadNeedsAccount);
            expect(now().design).toBe(room);
        } finally {
            Element.prototype.scrollIntoView = before;
        }
    });

    it('regression: stored at an address the room may not show is told as failed, not placed as a plain box', async () => {
        const { now } = openRail(room, { ports: { upload: async () => 'http://files.example/part.stl' } });
        importFile(stlFile());
        await screen.findByRole('button', { name: words.importPlace });
        press(words.importPlace);
        expect(await alertText()).toBe(words.uploadFailed);
        expect(now().design).toBe(room);
    });
});

describe('a room design', () => {
    it('regression: that the host could not open is told, and why goes to the log', async () => {
        const broken = new Error('the disk is gone');
        const { now } = openRail(room, { ports: { openDesign: async () => { throw broken; } } });
        press(words.uploadDesign);
        expect(await alertText()).toBe(words.uploadDesignFailed);
        expect(vi.mocked(console.error).mock.calls.some((call) => call.includes(broken))).toBe(true);
        expect(now().design).toBe(room);
    });

    it.each(['{ "layout": ', 'null'])('regression: whose file holds %s is no room', async (text) => {
        const { now } = openRail(room);
        chooseFile(words.uploadDesign, new File([text], 'plan.room.json', { type: 'application/json' }));
        expect(await alertText()).toBe(words.uploadDesignFailed);
        expect(now().design).toBe(room);
    });

    it('regression: keeps only the account\'s own pictures and models, and the person is told how many were left out', async () => {
        const { piece, now } = openRail(room, { ports: { isOwnMedia: (url) => url.startsWith('/api/brain/uploads/') } });
        const model = (url: string): Parameters<typeof made>[1] => ({ kind: 'model', model: { url, format: 'glb', size: [1, 1, 1] } });
        const design = canvasRoomDesignFrom({
            ...roomLayoutDesign('kitchen'), schemaVersion: 3,
            furniture: [
                made('mine', model('/api/brain/uploads/t1/part.glb')), made('theirs', model('https://files.example/part.glb')),
                made('poster', { kind: 'poster', imageUrl: 'https://files.example/plan.png' }),
            ],
        });
        chooseFile(words.uploadDesign, new File([JSON.stringify(design)], 'plan.room.json', { type: 'application/json' }));
        await screen.findByText(words.importOpened);
        expect(now().design.furniture.map(({ id }) => id)).toEqual(['mine', 'poster']);
        expect(piece('poster').imageUrl).toBeUndefined();
        expect(screen.getByText(words.importOutside.replace('{n}', '2'))).toBeTruthy();
    });

    it('regression: that the host could not put in this one\'s place is told, and why goes to the log', async () => {
        const broken = new Error('the board is gone');
        const select = vi.fn();
        render(<RoomDesignerRail design={room} change={() => { throw broken; }} applyPreset={vi.fn()} selection={{ id: null, select }}
            palette={GREY_PALETTE} labels={words} ports={{ upload: async () => null, download: vi.fn() }} />);
        chooseFile(words.uploadDesign, new File([JSON.stringify(roomLayoutDesign('kitchen'))], 'kitchen.room.json', { type: 'application/json' }));
        expect(await alertText()).toBe(words.replaceFailed);
        expect(vi.mocked(console.error).mock.calls.some((call) => call.includes(broken))).toBe(true);
        expect(screen.queryByText(words.importOpened)).toBeNull();
        expect(select).not.toHaveBeenCalled();
    });
});

describe('a picture', () => {
    it('that could not be stored leaves the piece as it was, and can be tried again', async () => {
        const design = building({ furniture: [made('poster', { kind: 'poster', position: [0, 1.6, -4.9] })] });
        const upload = vi.fn<Upload>(async () => 'https://files.example/plan.png').mockResolvedValueOnce(null);
        const { now, piece } = openRail(design, { picked: 'poster', ports: { upload } });
        const picture = new File(['png'], 'plan.png', { type: 'image/png' });
        chooseFile(words.uploadImage, picture);
        expect(await alertText()).toBe(words.uploadFailed);
        expect(now().design).toBe(design);
        expect(isOff(button(words.uploadImage))).toBe(false);
        chooseFile(words.uploadImage, picture);
        await waitFor(() => expect(piece('poster').imageUrl).toBe('https://files.example/plan.png'));
        expect(screen.queryByRole('alert')).toBeNull();
    });

    it('regression: whose upload broke off says so, and is not "uploading" for ever', async () => {
        const design = building({ furniture: [made('poster', { kind: 'poster', position: [0, 1.6, -4.9] })] });
        const { now } = openRail(design, { picked: 'poster', ports: { upload: async () => { throw new Error('offline'); } } });
        chooseFile(words.uploadImage, new File(['png'], 'plan.png', { type: 'image/png' }));
        expect(await alertText()).toBe(words.uploadFailed);
        expect(screen.queryByText(words.uploading)).toBeNull();
        expect(isOff(button(words.uploadImage))).toBe(false);
        expect(now().design).toBe(design);
    });
});

/** A room with one uploaded model in it. */
const modelled: CanvasRoomDesign = canvasRoomDesignFrom({
    ...room, furniture: [...room.furniture, made('part-1', { kind: 'model', model: { url: 'https://files.example/part.stl', format: 'stl', size: [0.25, 1, 0.5] } })],
});

/** Export the room as a person does, and give back what the host was asked to save. */
async function exported(ports: Partial<RoomDesignerPorts>) {
    const saveFile = vi.fn<NonNullable<RoomDesignerPorts['saveFile']>>();
    const { unmount } = openRail(modelled, { ports: { saveFile, ...ports } });
    press(words.exportModel);
    press(words.exportPrepare);
    await screen.findByRole('button', { name: words.exportSave });
    press(words.exportSave);
    expect(saveFile).toHaveBeenCalledTimes(1);
    const [data, fileName] = saveFile.mock.calls[0]!;
    return { file: new File([data], fileName), unmount };
}

describe('an office in a file', () => {
    const openOffice = async (upload: Upload) => {
        const { file, unmount } = await exported({ readModel: () => stlFile().arrayBuffer() });
        unmount();
        const rail = openRail(roomLayoutDesign('kitchen'), { ports: { upload } });
        importFile(file);
        await screen.findByRole('button', { name: words.importOffice });
        press(words.importOffice);
        press(words.importReplaceConfirm);
        return rail;
    };

    it('opens without the model that could not be stored, and says that one is missing', async () => {
        const { now } = await openOffice(async () => null);
        expect(await screen.findByText(words.importOpened)).toBeTruthy();
        expect(screen.getByText('Left out, because their models could not be stored: 1.')).toBeTruthy();
        expect(now().design.furniture.map(({ kind }) => kind)).toEqual(room.furniture.map(({ kind }) => kind));
    });

    it('regression: opens for a guest too, without the model there is no workspace to keep', async () => {
        const { now } = await openOffice(async () => { throw new UploadNeedsAccount(); });
        expect(await screen.findByText(words.importOpened)).toBeTruthy();
        expect(screen.getByText('Left out, because their models could not be stored: 1.')).toBeTruthy();
        expect(now().design.furniture.map(({ kind }) => kind)).toEqual(room.furniture.map(({ kind }) => kind));
    });

    it('replaces nothing when sending its model broke off', async () => {
        const { now } = await openOffice(async () => { throw new Error('offline'); });
        expect(await screen.findByText(words.uploadFailed)).toBeTruthy();
        expect(now().design).toEqual(roomLayoutDesign('kitchen'));
    });
});

describe('a model over a limit', () => {
    const limits = { ...MODEL_LIMITS };
    afterEach(() => { Object.assign(MODEL_LIMITS, limits); });
    /** The refusal as it starts, up to its first number. */
    const said = (code: ModelRefusal) => words.refusal[code].split('{')[0]!;

    it('regression: that a saved room already holds keeps its piece, which says why it is a plain box', async () => {
        Object.assign(MODEL_LIMITS, { triangles: 0 });
        const { piece } = openRail(modelled, { picked: 'part-1', ports: { readModel: () => stlFile().arrayBuffer() } });
        expect(await screen.findByText((text) => text.startsWith(said('too-many-triangles')))).toBeTruthy();
        expect(piece('part-1').model?.url).toBe('https://files.example/part.stl');
        expect(isOff(button(words.remove))).toBe(false);
    });

    it('regression: or whose file did not arrive, which is no fault of the model\'s, says that it is a plain box', async () => {
        openRail(modelled, { picked: 'part-1', ports: { readModel: async () => { throw new Error('HTTP 404'); } } });
        expect(await screen.findByText(words.exportOmittedModel.replace('{name}', words.kind.model))).toBeTruthy();
    });

    it('regression: of the room, for the pictures of all its models together, has words of its own', () => {
        const text = refusalText({ code: 'room-pictures-too-large', detail: { actual: 3, limit: 2 } }, words);
        expect(text).toBeTruthy();
        expect(text).not.toBe(refusalText({ code: 'texture-too-large', detail: { actual: 3, limit: 2 } }, words));
        expect(text).not.toContain('{');
    });

    it('regression: an office names the models it is opened without, before anything is replaced', async () => {
        const { file, unmount } = await exported({ readModel: () => stlFile().arrayBuffer() });
        unmount();
        // Its one model has one part.
        Object.assign(MODEL_LIMITS, { nodes: 0 });
        const { now } = openRail(room);
        importFile(file);
        await screen.findByRole('button', { name: words.importOffice });
        const [before, after] = words.importLeftOut.split('{names}') as [string, string];
        const told = screen.getByText((text) => text.startsWith(before)).textContent!;
        expect(told.slice(before.length, told.length - after.length)).not.toBe('');
        expect(now().design).toBe(room);
    });

    it('regression: an office with more parts than one piece may have is not stored as a piece, and can still be opened', async () => {
        const { file, unmount } = await exported({ readModel: () => stlFile().arrayBuffer() });
        unmount();
        // The model in it has one part.
        Object.assign(MODEL_LIMITS, { nodes: 1 });
        const upload = vi.fn<Upload>(async () => 'https://files.example/office.glb');
        const { now } = openRail(room, { ports: { upload } });
        importFile(file);
        await screen.findByRole('button', { name: words.importPlace });
        press(words.importPlace);
        expect(await alertText()).toContain(said('too-many-nodes'));
        expect(upload).not.toHaveBeenCalled();
        expect(now().design).toBe(room);
        await waitFor(() => expect(isOff(button(words.importOffice))).toBe(false));
    });
});

describe('an export', () => {
    it('is not offered by a host that cannot save a file, which can still bring one in', () => {
        openRail(room);
        expect(screen.queryByRole('button', { name: words.exportModel })).toBeNull();
        expect(button(words.uploadModel)).toBeTruthy();
    });

    it('regression: says what its models lost or left open, before the file goes anywhere', async () => {
        await exported({ readModel: () => stlFile().arrayBuffer() });
        expect(screen.getByText(words.importNotes)).toBeTruthy();
        expect(screen.getByText(words.warning['no-units'])).toBeTruthy();
    });

    it('with a model that cannot be read is still saved, and says which piece is a plain box', async () => {
        const { file } = await exported({ readModel: async () => { throw new Error('gone'); } });
        expect(file.name).toBe('hq.glb');
        expect(file.size).toBeGreaterThan(0);
        expect(screen.getByText('Your model: its 3D model could not be read, so it is a plain box')).toBeTruthy();
    });
});
