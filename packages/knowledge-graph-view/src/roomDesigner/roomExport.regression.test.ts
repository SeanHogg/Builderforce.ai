// @vitest-environment jsdom
/** An export that is stopped ends what it is doing: the download of a model, and the reading of it. */
import { afterEach, describe, expect, it, vi } from 'vitest';
import { canvasRoomDesignFrom, roomLayoutDesign } from '@builderforce/creation-canvas-contract';
import { MODEL_LIMITS, importModel } from '@builderforce/stage3d/models';
import { GREY_PALETTE, stlFile } from './railFixture';
import { exportRoom, type RoomExportRequest } from './roomExport';

const URL_OF_MODEL = 'https://files.example/part.stl';
const design = canvasRoomDesignFrom({
    ...roomLayoutDesign('standup'), schemaVersion: 3,
    furniture: [{ id: 'part-1', kind: 'model', position: [0, 0, 0], yaw: 0, scale: [1, 1, 1], model: { url: URL_OF_MODEL, format: 'stl', size: [0.25, 1, 0.5] } }],
});
const request = (readModel: RoomExportRequest['readModel']): RoomExportRequest => ({
    design, scope: { kind: 'world' }, name: 'Office', pieceNames: new Map(), palette: GREY_PALETTE, readModel,
});

afterEach(() => { vi.restoreAllMocks(); });

it('regression: the download of a model can be stopped with the export', async () => {
    const { signal } = new AbortController();
    const readModel = vi.fn((_url: string, _signal?: AbortSignal) => stlFile().arrayBuffer());
    const { unread } = await exportRoom(request(readModel), signal, () => undefined);
    expect(unread).toEqual([]);
    expect(readModel).toHaveBeenCalledWith(URL_OF_MODEL, signal);
});

const limits = { ...MODEL_LIMITS };
afterEach(() => { Object.assign(MODEL_LIMITS, limits); });

it('regression: a model goes by what the person calls its piece, in their language', async () => {
    const { data } = await exportRoom({ ...request(() => stlFile().arrayBuffer()), pieceNames: new Map([['part-1', 'Ihr Modell']]) }, new AbortController().signal, () => undefined);
    const { twin, dispose } = await importModel({ data });
    dispose();
    expect(twin!.models.map(({ name }) => name)).toEqual(['Ihr Modell']);
    expect(new TextDecoder().decode(data)).not.toContain('Model 1');
});

it('regression: a model that is stored already is not left out for a limit that came later', async () => {
    const one = { ...request(() => stlFile().arrayBuffer()), scope: { kind: 'piece', pieceId: 'part-1' } as const };
    const { data } = await exportRoom(one, new AbortController().signal, () => undefined);
    const stored = canvasRoomDesignFrom({ ...design, furniture: design.furniture.map((item) => ({ ...item, model: { ...item.model!, format: 'glb' } })) });
    Object.assign(MODEL_LIMITS, { depth: 0 });
    await expect(importModel({ data }, { asPiece: true })).rejects.toMatchObject({ code: 'too-deep' });
    const { unread } = await exportRoom({ ...request(async () => data), design: stored }, new AbortController().signal, () => undefined);
    expect(unread).toEqual([]);
});

describe('an office with several models', () => {
    const NAMES = ['Pump', 'Tank', 'Valve', 'Mast'];
    const yard = canvasRoomDesignFrom({
        ...design, furniture: NAMES.map((name, at) => ({ ...design.furniture[0]!, id: `part-${at}`, model: { ...design.furniture[0]!.model!, url: `https://files.example/${name}.stl` } })),
    });
    const yardRequest = (readModel: RoomExportRequest['readModel']) => ({ ...request(readModel), design: yard, pieceNames: new Map(NAMES.map((name, at) => [`part-${at}`, name])) });

    it('regression: is given up as soon as they have more triangles than one file may, and the next one is not read', async () => {
        // Each has one.
        Object.assign(MODEL_LIMITS, { triangles: 2 });
        const readModel = vi.fn(() => stlFile().arrayBuffer());
        await expect(exportRoom(yardRequest(readModel), new AbortController().signal, () => undefined))
            .rejects.toMatchObject({ code: 'too-many-file-triangles', detail: { actual: 3, limit: 2, subject: 'Pump, Tank, Valve' } });
        expect(readModel).toHaveBeenCalledTimes(3);
    });

    it('regression: one that several pieces show is read once, and counts for each of them', async () => {
        Object.assign(MODEL_LIMITS, { triangles: 1 });
        const same = { ...yard, furniture: yard.furniture.slice(0, 2).map((item) => ({ ...item, model: design.furniture[0]!.model! })) };
        const readModel = vi.fn(() => stlFile().arrayBuffer());
        await expect(exportRoom({ ...yardRequest(readModel), design: same }, new AbortController().signal, () => undefined))
            .rejects.toMatchObject({ code: 'too-many-file-triangles', detail: { actual: 2, limit: 1, subject: 'Pump, Tank' } });
        expect(readModel).toHaveBeenCalledTimes(1);
    });

    it('regression: tells what the reading of them found, each thing once', async () => {
        const { warnings } = await exportRoom(yardRequest(() => stlFile().arrayBuffer()), new AbortController().signal, () => undefined);
        expect(warnings).toContain('no-units');
        expect(new Set(warnings).size).toBe(warnings.length);
    });
});

it('regression: a model is not read to its end for an export that was stopped meanwhile', async () => {
    const facets = 40_000;
    const data = new ArrayBuffer(84 + facets * 50);
    new DataView(data).setUint32(80, facets, true);
    const read = vi.spyOn(DataView.prototype, 'getFloat32');
    const stopping = new AbortController();
    const readModel = async () => {
        let looks = 0;
        // Each look at the clock finds the page's turn come; the person stops at the fourth.
        vi.spyOn(Date, 'now').mockImplementation(() => {
            looks += 1;
            if (looks === 4) stopping.abort();
            return looks * 1_000;
        });
        return data;
    };
    await expect(exportRoom(request(readModel), stopping.signal, () => undefined)).rejects.toMatchObject({ name: 'AbortError' });
    expect(read.mock.calls.length).toBeLessThan(facets * 9);
});
