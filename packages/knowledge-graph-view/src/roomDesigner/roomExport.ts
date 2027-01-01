/**
 * Writing the office (or one level, one piece, or the whole World) as a GLB: read the uploaded models it uses, put the twin together
 * from the design and the host's rows, and write it. Loaded with the 3D engine, when a person asks for a file.
 */

import type { CanvasRoomDesign } from '@builderforce/creation-canvas-contract';
import type { RoomPalette } from '@builderforce/stage3d';
import { exportTwin, readTwinModelInSlices, twinOfRoomDesign, type OmittedTwinPart, type TwinDocument, type TwinModel, type TwinScope } from '@builderforce/stage3d/models';
import { surroundingsModel, worldSurroundings } from '../stage/world/worldSurroundings';
import { SURROUNDINGS_ID } from './officeOfTwin';
import type { RoomDesignerPorts, RoomSurroundings } from './roomDesignerTypes';

export interface RoomExportRequest {
    design: CanvasRoomDesign;
    scope: TwinScope;
    name: string;
    pieceNames: ReadonlyMap<string, string>;
    palette: RoomPalette;
    readModel: RoomDesignerPorts['readModel'];
    /** Given: what stands around the office goes into the file too. */
    surroundings?: RoomSurroundings | undefined;
}

export type RoomExportProgress = { step: 'reading'; n: number; total: number } | { step: 'writing' };

export interface RoomExportFile {
    data: ArrayBuffer;
    triangles: number;
    /** Private fields that stayed behind. */
    omitted: OmittedTwinPart[];
    /** Pieces drawn as a plain box, because their model could not be read. */
    unread: string[];
    /** Objects around the office that went without their private name. */
    unnamed: number;
}

/** The uploaded models the twin needs, each address read once; one that cannot be read is left out and said so. */
async function readModels({ design, readModel }: RoomExportRequest, twin: TwinDocument, signal: AbortSignal, onProgress: (at: RoomExportProgress) => void): Promise<Map<string, TwinModel>> {
    const inFile = new Set(twin.pieces.map((piece) => piece.id));
    const wanted = new Map(design.furniture.flatMap(({ id, model }) => (model && inFile.has(id) ? [[model.url, model]] : [])));
    const models = new Map<string, TwinModel>();
    let n = 0;
    for (const { url, format } of wanted.values()) {
        n += 1;
        onProgress({ step: 'reading', n, total: wanted.size });
        try {
            if (!readModel) continue;
            const data = await readModel(url, signal);
            models.set(url, (await readTwinModelInSlices({ data, format }, { id: `model-${n}`, name: `Model ${n}` }, { signal })).model);
        } catch (error) {
            signal.throwIfAborted();
            console.error('[room] an uploaded model could not be read for the export', url, error);
        }
    }
    return models;
}

/** The twin with what stands around the office added as one piece of named blocks. */
function withSurroundings(twin: TwinDocument, { places, privateIds }: RoomSurroundings, design: CanvasRoomDesign): { twin: TwinDocument; unnamed: number } {
    const { boxes, unnamed } = worldSurroundings(places, design, privateIds);
    const model = surroundingsModel(SURROUNDINGS_ID, twin.name, boxes);
    if (!model) return { twin, unnamed };
    const piece = { id: SURROUNDINGS_ID, kind: 'model' as const, name: twin.name, position: [0, 0, 0] as [number, number, number], yaw: 0, scale: [1, 1, 1] as [number, number, number], mesh: model.id };
    return { twin: { ...twin, pieces: [...twin.pieces, piece], models: [...twin.models, model] }, unnamed };
}

/** Write the file. Stopping (`signal`) ends whatever is under way: the download or the reading of a model, or the writing. */
export async function exportRoom(request: RoomExportRequest, signal: AbortSignal, onProgress: (at: RoomExportProgress) => void): Promise<RoomExportFile> {
    const { design, scope, name, pieceNames, palette, surroundings } = request;
    const twinWith = (models: ReadonlyMap<string, TwinModel>) => twinOfRoomDesign(design, {
        name, scope, models, describe: ({ id }) => { const called = pieceNames.get(id); return called ? { name: called } : {}; },
    });
    const bare = twinWith(new Map());
    const models = await readModels(request, bare, signal, onProgress);
    onProgress({ step: 'writing' });
    // A small file is written in one go: let the page say so first.
    await new Promise((resolve) => { setTimeout(resolve, 0); });
    signal.throwIfAborted();
    const office = twinWith(models);
    const { twin, unnamed } = surroundings ? withSurroundings(office, surroundings, design) : { twin: office, unnamed: 0 };
    const { data, triangles, omitted } = await exportTwin(twin, { palette, signal });
    signal.throwIfAborted();
    const standing = new Set(bare.pieces.map(({ id }) => id));
    const unread = design.furniture.filter(({ id, model }) => model && !models.has(model.url) && standing.has(id)).map(({ id }) => id);
    return { data, triangles, omitted, unread, unnamed };
}
