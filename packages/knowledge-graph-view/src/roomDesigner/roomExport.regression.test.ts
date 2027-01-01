// @vitest-environment jsdom
/** An export that is stopped ends what it is doing: the download of a model, and the reading of it. */
import { afterEach, expect, it, vi } from 'vitest';
import { canvasRoomDesignFrom, roomLayoutDesign } from '@builderforce/creation-canvas-contract';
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
