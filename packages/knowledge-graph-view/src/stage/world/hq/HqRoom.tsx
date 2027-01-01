/**
 * The HQ at the centre of the world (M:1684-1708): the canvas Room, built from its room design. A floor, a back wall and two
 * side walls, two low front walls either side of a 3.2 door gap, all translucent, and the design's furniture drawn by the
 * Room's own `RoomFurnitureLayer` (lit, shadowed, every kind the designer offers). Whatever the layer puts in `tableTop`
 * (the session diorama) lies on the first table.
 *
 * Pure visual: narrow props, no context, no document reads and no place types. The layer (`HqRoomLayer`) resolves the
 * furniture's palette (`useRoomPalette` reads the theme tokens on `<html>`) and tags the shell through `wrapShell`
 * (the HQ's shared place handle) and draws no caption here: the HQ's plate is the signs layer's (`placeAnchors`' `hq`).
 * Each piece of furniture carries its own tag (`hqFurniture.tsx`), so Design mode moves, turns and removes it through the
 * host's room writer. A tagged group's children are its body, so the furniture stands beside the shell, never inside it.
 */

import type { ReactNode } from 'react';
import { useMemo } from 'react';
import { visibleRoomFurniture } from '@builderforce/creation-canvas-contract';
import { RoomFurnitureLayer, furnitureDims, type RoomPalette } from '@builderforce/stage3d';
import type { ThemeColors } from '../../../scene/themeTokens';
import type { AgentWorldCopy, WorldRoom } from '../../../viewSpec/agentWorldTypes';
import { Part } from '../landmarks/parts';
import { boxShape } from '../worldShapes';
import { hqShell } from './hqShell';
import { designInView, groundInView, levelsInView } from '../../../roomDesigner/roomView';
import { useRoomFurnitureTags } from './hqFurniture';
import { HqLevels } from './hqLevels';
import { roomModelRenderer } from './RoomModel';
import { HQ_BASE, hqDesignOf } from './hqLayout';

const WALL_SURFACE = { transparent: true, opacity: 0.92 } as const;
/** What lies on the table floats this far over its top. */
const TABLE_TOP_LIFT = 0.02;

export interface HqRoomProps {
    colors: Pick<ThemeColors, 'roomFloor' | 'worldWall'>;
    /** The furniture's resolved palette (the layer reads it: `useRoomPalette`). */
    palette: RoomPalette;
    /** The room design and its writer. Absent ⇒ the stand-up room (`hqDesignOf`), read-only. */
    room: WorldRoom | undefined;
    /** Design mode: the furniture is tagged for moving, turning and removing. */
    designing: boolean;
    /** The picked piece (`pickedPiece.ts`), drawn with its selection ring while designing. */
    picked?: string | null;
    furnitureCopy: AgentWorldCopy['furniture'];
    /** What an uploaded model's box says while its file loads, and when it cannot be drawn. */
    modelCopy: Pick<AgentWorldCopy, 'modelLoading' | 'modelFailed'>;
    /** Lies on the first table, at its top's centre; absent or no table ⇒ nothing. */
    tableTop?: ReactNode;
    /** Wraps the shell (floor, walls, table top) — the layer's tagged group. Absent ⇒ untagged. */
    wrapShell?: (shell: ReactNode) => ReactNode;
}

export function HqRoom({ colors, palette, room, designing, picked = null, furnitureCopy, modelCopy, tableTop, wrapShell }: HqRoomProps) {
    const readModel = room?.readModel;
    const { modelLoading: loading, modelFailed: failed } = modelCopy;
    const problem = room?.modelProblem;
    const renderModel = useMemo(() => readModel && roomModelRenderer(readModel, { loading, failed }, problem), [readModel, loading, failed, problem]);
    const given = room?.design;
    const stored = useMemo(() => hqDesignOf(given), [given]);
    const pieces = useRoomFurnitureTags(stored, room, furnitureCopy, designing, picked);
    const view = room?.view;
    const level = view?.level, inside = view?.inside ?? null;
    const arranged = pieces.shown;
    // The level on show, or the inside of a piece: what is hidden is not drawn, so it is neither clicked nor lit.
    const design = useMemo(() => designInView(arranged, { level, inside }), [arranged, level, inside]);
    const shell = useMemo(() => hqShell(design.floor.width, design.floor.depth, design.wall.height), [design]);
    const floorColor = design.floor.color ?? colors.roomFloor;
    const wallColor = design.wall.color ?? colors.worldWall;
    const table = visibleRoomFurniture(design).find((piece) => piece.kind === 'tableRound' || piece.kind === 'tableLong');
    const body = <>
        <Part shape={boxShape(shell.floor.size)} color={floorColor} at={[...shell.floor.at]} shadow="receive" />
        {shell.walls.map((part) => <Part key={part.id} shape={boxShape(part.size)} color={wallColor} at={[...part.at]} surface={WALL_SURFACE} />)}
        {table && tableTop != null && <group position={[table.position[0], shell.floorTop + table.position[1] + furnitureDims(table).h + TABLE_TOP_LIFT, table.position[2]]}>
            {tableTop}
        </group>}
    </>;
    const place = { level, inside };
    return <group position-y={HQ_BASE}>
        {!groundInView(arranged, place) ? null : wrapShell ? wrapShell(body) : <group>{body}</group>}
        <group position-y={shell.floorTop}>
            <HqLevels levels={levelsInView(arranged, place)} width={design.floor.width} depth={design.floor.depth} color={floorColor} />
            <pieces.Provider value={pieces.tagOf}>
                <RoomFurnitureLayer design={design} palette={palette} designing={pieces.designing} renderModel={renderModel} />
            </pieces.Provider>
        </group>
    </group>;
}
