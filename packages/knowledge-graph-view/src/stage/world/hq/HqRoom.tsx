/**
 * The HQ at the centre of the world (M:1684-1708): the canvas Room, built from its room design. A floor, a back wall and two
 * side walls, two low front walls either side of a 3.2 door gap, all translucent, and the design's furniture drawn by the
 * Room's own `RoomFurnitureLayer` (lit, shadowed, every kind the designer offers). On the first table lies the session
 * diorama, a block per board card in the card's colour, with the board's name and Open above it.
 */

import { useEffect, useMemo } from 'react';
import { Html } from '@react-three/drei';
import { PlaneGeometry } from 'three';
import { defaultCanvasRoomDesign, type CanvasRoomDesign } from '@builderforce/creation-canvas-contract';
import { RoomFurnitureLayer, furnitureDims, useRoomPalette } from '@builderforce/stage3d';
import type { ThemeColors } from '../../../scene/themeTokens';
import type { AgentWorldCopy } from '../../../viewSpec/agentWorldTypes';
import { SHADOWED, useWorldMaterial } from '../worldMaterial';
import { useCanvasTexture } from '../board/canvasTexture';
import { DIORAMA_TEXTURE, drawDiorama } from '../board/cardTexture';
import { hqShell } from './hqShell';

/** The HQ stands on the plaza (0.1 high, M:1546); its floor is centred this high (M:1691). */
const HQ_BASE = 0.12;
const WALL_SURFACE = { transparent: true, opacity: 0.92 } as const;
/** The diorama's sheet (M:1702). */
const DIORAMA_SIZE = [1.4, 0.88] as const;

export interface HqRoomProps {
    colors: ThemeColors;
    theme: 'light' | 'dark';
    design: CanvasRoomDesign | undefined;
    /** One band colour per board card, in the board's order; none ⇒ no diorama. */
    bands: readonly string[];
    copy: AgentWorldCopy;
    /** Opens the board from the diorama. Absent ⇒ the caption has no Open. */
    openBoard: (() => void) | undefined;
}

function Diorama({ at, bands, face, copy, openBoard }: { at: readonly [number, number, number]; bands: readonly string[]; face: string; copy: AgentWorldCopy; openBoard: (() => void) | undefined }) {
    const sheet = useMemo(() => new PlaneGeometry(...DIORAMA_SIZE), []);
    useEffect(() => () => sheet.dispose(), [sheet]);
    const texture = useCanvasTexture(DIORAMA_TEXTURE.width, DIORAMA_TEXTURE.height, (ctx, w, h) => drawDiorama(ctx, w, h, bands, face), [face, ...bands].join('|'));
    return <>
        <mesh geometry={sheet} rotation-x={-Math.PI / 2} position={[...at]}>
            <meshBasicMaterial map={texture} toneMapped={false} />
        </mesh>
        <Html center position={[at[0], at[1] + 0.55, at[2]]} zIndexRange={[4, 1]}>
            <span className="aw-site-label">{copy.board}{openBoard ? <> · <button type="button" onClick={openBoard}>{copy.actOpen}</button></> : null}</span>
        </Html>
    </>;
}

export function HqRoom({ colors, theme, design: given, bands, copy, openBoard }: HqRoomProps) {
    const design = useMemo(() => given ?? defaultCanvasRoomDesign(), [given]);
    const shell = useMemo(() => hqShell(design.floor.width, design.floor.depth, design.wall.height), [design]);
    const palette = useRoomPalette(theme);
    const floor = useWorldMaterial(design.floor.color ?? colors.roomFloor);
    const wall = useWorldMaterial(design.wall.color ?? colors.worldWall, WALL_SURFACE);
    const table = design.furniture.find((piece) => piece.kind === 'tableRound' || piece.kind === 'tableLong');
    return <group position-y={HQ_BASE}>
        <mesh material={floor} position={[...shell.floor.at]} receiveShadow><boxGeometry args={[...shell.floor.size]} /></mesh>
        {shell.walls.map((part) => <mesh key={part.id} material={wall} position={[...part.at]} {...SHADOWED}>
            <boxGeometry args={[...part.size]} />
        </mesh>)}
        <group position-y={shell.floorTop}>
            <RoomFurnitureLayer design={design} palette={palette} />
        </group>
        {table && bands.length > 0 && <Diorama at={[table.position[0], shell.floorTop + furnitureDims(table).h + 0.02, table.position[2]]}
            bands={bands} face={colors.bg} copy={copy} openBoard={openBoard} />}
        <Html center position={[0, design.wall.height + 0.6, -design.floor.depth / 2]} zIndexRange={[4, 1]}>
            <span className="aw-site-label">{copy.groupHq}</span>
        </Html>
    </group>;
}
