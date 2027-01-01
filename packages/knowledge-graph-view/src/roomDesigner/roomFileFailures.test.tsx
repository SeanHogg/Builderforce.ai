// @vitest-environment jsdom
/** What a person is told when a file is too big, cannot be stored or read, or the host can save none: and that the room stays as it was. */
import { screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { canvasRoomDesignFrom, roomLayoutDesign, type CanvasRoomDesign } from '@builderforce/creation-canvas-contract';
import { building, piece as made } from './buildingFixture';
import { stlFile } from './railFixture';
import { button, chooseFile, importFile, isOff, openRail, press } from './railDriver.test-util';
import { ROOM_DESIGNER_LABELS_EN as words, type RoomDesignerPorts } from './index';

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

    it('replaces nothing when sending its model broke off', async () => {
        const { now } = await openOffice(async () => { throw new Error('offline'); });
        expect(await screen.findByText(words.uploadFailed)).toBeTruthy();
        expect(now().design).toEqual(roomLayoutDesign('kitchen'));
    });
});

describe('an export', () => {
    it('is not offered by a host that cannot save a file, which can still bring one in', () => {
        openRail(room);
        expect(screen.queryByRole('button', { name: words.exportModel })).toBeNull();
        expect(button(words.uploadModel)).toBeTruthy();
    });

    it('with a model that cannot be read is still saved, and says which piece is a plain box', async () => {
        const { file } = await exported({ readModel: async () => { throw new Error('gone'); } });
        expect(file.name).toBe('hq.glb');
        expect(file.size).toBeGreaterThan(0);
        expect(screen.getByText('Your model: its 3D model could not be read, so it is a plain box')).toBeTruthy();
    });
});
