/**
 * Writing the office (or one level, one piece, or the whole World) as a GLB: read the uploaded models it uses, put the twin together
 * from the design and the host's rows, and write it. Loaded with the 3D engine, when a person asks for a file.
 */

import { aroundOfficeId, type CanvasRoomDesign, type RoomFurnitureModel } from '@builderforce/creation-canvas-contract';
import type { RoomPalette } from '@builderforce/stage3d';
import {
    MODEL_LIMITS, ModelRefused, exportTwin, largestNames, readTwinModelInSlices, twinOfRoomDesign,
    type ModelWarning, type OmittedTwinPart, type TwinDocument, type TwinModel, type TwinPiece, type TwinScope,
} from '@builderforce/stage3d/models';
import { PLINTH_TOP } from '../stage/world/landmarks/parts';
import { plinthScale } from '../stage/world/landmarks/PlinthModel';
import type { WorldPaint } from '../stage/world/worldFile/worldFigures';
import { worldSurroundings, type SurroundingsToWrite, type WithheldAround } from '../stage/world/worldSurroundings';
import type { RoomDesignerPorts } from './roomDesignerTypes';

export interface RoomExportRequest {
    design: CanvasRoomDesign;
    scope: TwinScope;
    name: string;
    pieceNames: ReadonlyMap<string, string>;
    palette: RoomPalette;
    readModel: RoomDesignerPorts['readModel'];
    /** Given: what stands around the office goes into the file too. */
    around?: PaintedSurroundings | undefined;
}

/** What stands around the office, and the colours of the theme on show. */
export type PaintedSurroundings = SurroundingsToWrite & { paint: WorldPaint };

const NOTHING_AROUND: WithheldAround = { unnamed: 0, privateFiles: 0, untitled: 0, others: 0, city: 0 };

export type RoomExportProgress = { step: 'reading'; n: number; total: number } | { step: 'writing' };

export interface RoomExportFile {
    data: ArrayBuffer;
    triangles: number;
    /** Private fields that stayed behind. */
    omitted: OmittedTwinPart[];
    /** Pieces drawn as a plain box, because their model could not be read. */
    unread: string[];
    /** Creations around the office whose 3D file could not be read: by name. Their plinth stands empty. */
    bare: string[];
    /** What of the World around the office stayed behind. */
    withheld: WithheldAround;
    /** What the uploaded models lost on the way into the file. */
    warnings: ModelWarning[];
}

type ReadTwinModel = Awaited<ReturnType<typeof readTwinModelInSlices>>;

/** One uploaded model as it goes into the file, or null, and said so in the log, when it cannot be read. It is stored already, so it is held to no newer limit. */
async function readOne(
    readModel: NonNullable<RoomExportRequest['readModel']>, { url, format }: RoomFurnitureModel, as: { id: string; name: string }, signal: AbortSignal,
): Promise<ReadTwinModel | null> {
    try {
        const data = await readModel(url, signal);
        return await readTwinModelInSlices({ data, format }, as, { signal, stored: true, asPiece: true });
    } catch (error) {
        signal.throwIfAborted();
        console.error('[room] an uploaded model could not be read for the export', url, error);
        return null;
    }
}

/** Reads the uploaded models of one file, each address once. Ends as soon as they are more than one file may hold, so nobody waits for the rest of them. */
class ModelReader {
    readonly warnings = new Set<ModelWarning>();
    private readonly known = new Map<string, ReadTwinModel | null>();
    private readonly shown: { name: string; size: number }[] = [];
    private triangles = 0;

    constructor(private readonly readModel: RoomExportRequest['readModel'], private readonly signal: AbortSignal) {}

    /** Null: it cannot be read. `names`: what the person calls each piece that shows it; it has no name of its own and goes by the first. `id` is for one that was not read before. */
    async read(model: RoomFurnitureModel, id: string, names: readonly string[]): Promise<TwinModel | null> {
        let one = this.known.get(model.url);
        if (one === undefined) {
            one = this.readModel ? await readOne(this.readModel, model, { id, name: names[0] ?? '' }, this.signal) : null;
            this.known.set(model.url, one);
        }
        if (!one) return null;
        const { report } = one, limit = MODEL_LIMITS.triangles;
        for (const warning of report.warnings) this.warnings.add(warning);
        for (const name of names) this.shown.push({ name, size: report.triangles });
        this.triangles += report.triangles * names.length;
        if (this.triangles > limit) throw new ModelRefused('too-many-file-triangles', { actual: this.triangles, limit, subject: largestNames(this.shown) });
        return one.model;
    }
}

/** The uploaded models the twin needs, by address; one that cannot be read is left out. */
async function readModels(
    { design, readModel, pieceNames }: RoomExportRequest, twin: TwinDocument, reader: ModelReader, onProgress: (at: RoomExportProgress) => void,
): Promise<Map<string, TwinModel>> {
    const inFile = new Set(twin.pieces.map((piece) => piece.id));
    /** By address: the model, and what the person calls each piece that shows it. */
    const wanted = new Map<string, { model: RoomFurnitureModel; names: string[] }>();
    for (const { id, model } of design.furniture) {
        if (!model || !inFile.has(id)) continue;
        const names = wanted.get(model.url)?.names ?? [];
        names.push(pieceNames.get(id) ?? id);
        wanted.set(model.url, { model, names });
    }
    const models = new Map<string, TwinModel>();
    let n = 0;
    for (const { model, names } of readModel ? wanted.values() : []) {
        n += 1;
        onProgress({ step: 'reading', n, total: wanted.size });
        const one = await reader.read(model, `model-${n}`, names);
        if (one) models.set(model.url, one);
    }
    return models;
}

/** An embedded model that stands by itself, as big as `scale` makes it. */
const standing = (mesh: string, { id, name }: Pick<TwinModel, 'id' | 'name'>, position: TwinPiece['position'], scale = 1): TwinPiece =>
    ({ id, kind: 'model', name, position, yaw: 0, scale: [scale, scale, scale], mesh });

type Around = Pick<RoomExportFile, 'withheld' | 'bare'>;

/** The twin with the World around the office: its shapes, the creations that are 3D files of their own on their plinths, and its arrangement. */
async function withSurroundings(
    twin: TwinDocument, { design }: RoomExportRequest, { paint, ...surroundings }: PaintedSurroundings, reader: ModelReader, onProgress: (at: RoomExportProgress) => void,
): Promise<{ twin: TwinDocument } & Around> {
    const { models: figures, creations, world, withheld } = worldSurroundings(surroundings, design, paint, twin.name, aroundOfficeId);
    const pieces = figures.map((model) => standing(model.id, model, [0, 0, 0])), bare: string[] = [];
    // One that the office shows too, or several creations do, is in the file once.
    const models = new Set([...twin.models, ...figures]);
    for (const [at, { row, at: [x, y, z] }] of creations.entries()) {
        onProgress({ step: 'reading', n: at + 1, total: creations.length });
        const id = aroundOfficeId(`file-${at}`), model = await reader.read(row.model!, id, [row.title]);
        if (!model) { bare.push(row.title); continue; }
        models.add(model);
        pieces.push(standing(model.id, { id, name: row.title }, [x, y + PLINTH_TOP, z], plinthScale(model.size)));
    }
    return { twin: { ...twin, pieces: [...twin.pieces, ...pieces], models: [...models], world }, withheld, bare };
}

/** Write the file. Stopping (`signal`) ends whatever is under way: the download or the reading of a model, or the writing. */
export async function exportRoom(request: RoomExportRequest, signal: AbortSignal, onProgress: (at: RoomExportProgress) => void): Promise<RoomExportFile> {
    const { design, scope, name, pieceNames, palette, around } = request;
    const twinWith = (models: ReadonlyMap<string, TwinModel>) => twinOfRoomDesign(design, {
        name, scope, models, describe: ({ id }) => { const called = pieceNames.get(id); return called ? { name: called } : {}; },
    });
    const bare = twinWith(new Map()), reader = new ModelReader(request.readModel, signal);
    const models = await readModels(request, bare, reader, onProgress);
    onProgress({ step: 'writing' });
    // A small file is written in one go: let the page say so first.
    const said = () => new Promise((resolve) => { setTimeout(resolve, 0); });
    await said();
    signal.throwIfAborted();
    const office = twinWith(models);
    const all = around ? await withSurroundings(office, request, around, reader, onProgress) : { twin: office, withheld: NOTHING_AROUND, bare: [] };
    if (around) { onProgress({ step: 'writing' }); await said(); signal.throwIfAborted(); }
    const { data, triangles, omitted } = await exportTwin(all.twin, { palette, signal });
    signal.throwIfAborted();
    const inFile = new Set(bare.pieces.map(({ id }) => id));
    const unread = design.furniture.filter(({ id, model }) => model && !models.has(model.url) && inFile.has(id)).map(({ id }) => id);
    return { data, triangles, omitted, unread, bare: all.bare, withheld: all.withheld, warnings: [...reader.warnings] };
}
