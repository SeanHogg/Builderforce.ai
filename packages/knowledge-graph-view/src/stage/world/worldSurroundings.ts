/**
 * WHAT STANDS AROUND THE OFFICE, for an exported World: the real shapes of all of it (`worldFile/worldFigures.ts`) and the arrangement
 * that brings it back (`worldFile/worldRecord.ts`), from the host's rows, never from the live scene. Pure; loaded with the export.
 */

import { DESIGN_LAYOUT } from '@builderforce/creation-canvas-contract';
import type { TwinModel, TwinWorld } from '@builderforce/stage3d/models';
import type { RoomSurroundings } from '../../roomDesigner/roomDesignerTypes';
import type { AgentWorldRow } from '../../viewSpec/agentWorldTypes';
import { rowsAsLaid } from './build/layoutRows';
import type { HqRoomSize } from './hq/hqLayout';
import { layoutWithoutCity, movedCityThings } from './worldFile/cityThings';
import { rowsInWorld } from './worldFile/rowsInWorld';
import { creationFiles, worldFigures, type CreationFile, type FigureId, type WorldPaint } from './worldFile/worldFigures';
import { worldRecord } from './worldFile/worldRecord';

/** What a file of the whole World goes without, for the person to read before sharing it. */
export interface WithheldAround {
    /** Parts without their name, because it is private. */
    unnamed: number;
    /** Private creations that are 3D files of their own: their file is not in this one. */
    privateFiles: number;
    /** Sessions without their title, because this person may not share it. */
    untitled: number;
    /** Sessions this person is not in: nothing of them is in the file. */
    others: number;
    /** Moved buildings and districts of the code city without their places, because the person chose so. */
    city: number;
}

/** The surroundings to write. `withoutCity`: the places of moved buildings and districts, whose ids hold a path, stay out of the file. */
export type SurroundingsToWrite = RoomSurroundings & { withoutCity?: boolean | undefined };

export interface SurroundingsInFile {
    models: TwinModel[];
    /** The creations that are 3D files of their own, for whoever can read them. */
    creations: CreationFile[];
    world: TwinWorld;
    withheld: WithheldAround;
}

export function worldSurroundings(surroundings: SurroundingsToWrite, room: HqRoomSize, paint: WorldPaint, name: string, idOf: FigureId): SurroundingsInFile {
    const { sessions, privateIds = new Set<string>(), layout: whole = DESIGN_LAYOUT, withoutCity } = surroundings;
    const city = withoutCity ? movedCityThings(whole) : 0, layout = city ? layoutWithoutCity(whole) : whole, rows = rowsAsLaid(rowsInWorld(surroundings), layout);
    const unnamed = new Set<string>(), { world: record, untitled, others } = worldRecord({ rows, layout, sessions, privateIds });
    const world: TwinWorld = city ? { ...record, cityLeftOut: true } : record;
    const nameOf = (row: AgentWorldRow, fallback: string): string => {
        if (!privateIds.has(row.id)) return row.title || fallback;
        unnamed.add(row.id);
        return fallback;
    };
    const sessionName = (id: string) => world.names[id] ?? 'session';
    const models = worldFigures({ rows, layout, sessions, room, paint, nameOf, sessionName }, name, idOf);
    const files = creationFiles({ rows, room }), creations = files.filter(({ row }) => !privateIds.has(row.id));
    return { models, creations, world, withheld: { unnamed: unnamed.size, privateFiles: files.length - creations.length, untitled, others, city } };
}
