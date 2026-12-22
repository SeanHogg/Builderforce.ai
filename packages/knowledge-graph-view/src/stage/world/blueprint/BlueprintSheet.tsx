/**
 * The diagram on show, as a flat blueprint sheet lying on the ground (mockup sheet mesh, M:2749): a world layer reading the
 * stage's blueprint (`blueprintStore`), painted through the world's ONE canvas-texture seam and repainted only when the
 * diagram, its title block or the theme's tones change. It lies beside the pick, else at the centre of what is placed.
 */
import { useContext, useEffect, useMemo } from 'react';
import { DoubleSide, MeshBasicMaterial } from 'three';
import { StageBusContext } from '../../anchor/stageBus';
import type { Placement } from '../../types';
import { schemaKeyOf } from '../../../compute/tasks/placement/request';
import { useCanvasTexture } from '../board/canvasTexture';
import type { WorldLayerProps } from '../worldLayers';
import { drawBlueprint, type Blueprint2D } from './blueprintPaint';
import { useBlueprint, type BlueprintState } from './blueprintStore';

export const SHEET_TEXTURE = 1024;
const SHEET_Y = 0.06;
/** The sheet's side: this share of the placement's wider span, at least `MIN_SIDE` stage units. */
const SPAN_SHARE = 0.45;
const MIN_SIDE = 12;

/** Where the sheet lies and how big: beside the anchored mark (its slot), else the placement's centre. */
export function sheetFrame(placement: Pick<Placement, 'bounds' | 'position'> | null, slot: number): { x: number; z: number; side: number } {
    if (!placement) return { x: 0, z: 0, side: MIN_SIDE };
    const [minX, , minZ] = placement.bounds.min, [maxX, , maxZ] = placement.bounds.max;
    const side = Math.max(MIN_SIDE, Math.max(maxX - minX, maxZ - minZ) * SPAN_SHARE);
    if (slot >= 0) return { x: placement.position[slot * 3]! + side / 2, z: placement.position[slot * 3 + 2]!, side };
    return { x: (minX + maxX) / 2, z: (minZ + maxZ) / 2, side };
}

/** The repaint key: the diagram's identity and content (the ONE diagram digest), its title block and the tones. */
export const sheetKey = (sheet: BlueprintState, paper: string, ink: string): string =>
    [sheet.id, sheet.kind, sheet.title, sheet.subtitle, sheet.more ?? '', schemaKeyOf(sheet.model), paper, ink].join('¦');

export function BlueprintSheet({ colors }: WorldLayerProps) {
    const bus = useContext(StageBusContext);
    const sheet = useBlueprint(bus);
    if (!bus || !sheet) return null;
    const placement = bus.placement;
    const slot = sheet.anchor ? bus.slotOf(sheet.anchor) : -1;
    return <Sheet sheet={sheet} frame={sheetFrame(placement, slot)} paper={colors.accent} ink={colors.onAccent} />;
}

function Sheet({ sheet, frame, paper, ink }: { sheet: BlueprintState; frame: { x: number; z: number; side: number }; paper: string; ink: string }) {
    const texture = useCanvasTexture(SHEET_TEXTURE, SHEET_TEXTURE, (ctx, w, h) =>
        drawBlueprint(ctx as Blueprint2D, w, h, sheet.kind, sheet.model, { title: sheet.title, subtitle: sheet.subtitle, more: sheet.more }, { paper, ink }), sheetKey(sheet, paper, ink));
    const material = useMemo(() => new MeshBasicMaterial({ map: texture, toneMapped: false, transparent: true, side: DoubleSide }), [texture]);
    useEffect(() => () => material.dispose(), [material]);
    return (
        <mesh material={material} position={[frame.x, SHEET_Y, frame.z]} rotation-x={-Math.PI / 2} scale={[frame.side, frame.side, 1]}>
            <planeGeometry args={[1, 1]} />
        </mesh>
    );
}
