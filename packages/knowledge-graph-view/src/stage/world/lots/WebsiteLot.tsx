/**
 * A website lot (M:2767-2779): a pad with one low building per folder and a storey per file, roofed in the site's own colour
 * (`siteColour`: the design's warm orange, its teal). While the site runs its storeys glow in that colour and a beacon burns on
 * the pad's corner; while it starts the beacon pulses. The storeys and roofs are two instanced meshes over the layer's one unit
 * box, so a lot costs the same few draw calls whatever its size. The material is a prop, not a constructor argument, so a
 * recolour (theme, Running) keeps the instances' transforms. A pure visual: its shape, look and colours come in as props
 * (`lotViews`); the layer tags its group. The lot's name, run state and Expand are the signs layer's (`LotSign`, `lotAnchors`).
 */

import { useEffect, useLayoutEffect, useMemo, useRef, type RefObject } from 'react';
import type { BufferGeometry, InstancedMesh, MeshStandardMaterial } from 'three';
import { SHADOWED, useWorldMaterial } from '../worldMaterial';
import { finishInstances, writeInstance } from '../instanceMatrix';
import { useIdleLoop } from '../idleLoop';
import { useShapeGeometry } from '../worldShapes';
import { LOT, LOT_BEACON, type LotBox, type LotLook, type LotShape } from './lotLayout';
import type { LotColours } from './lotView';

const STOREY_SURFACE = { roughness: 0.6 } as const;
export const BEACON_GLOW = 1.2;

export interface WebsiteLotProps {
    shape: LotShape;
    look: LotLook;
    colours: LotColours;
    /** The layer's one unit box (`UNIT_BOX`) the pad, every storey and every roof scale. */
    box: BufferGeometry;
    reducedMotion: boolean;
}

/** Writes each box's transform (a unit box scaled to its size) into the instanced mesh. */
function useBoxes(mesh: RefObject<InstancedMesh | null>, boxes: readonly LotBox[]): void {
    useLayoutEffect(() => {
        const target = mesh.current;
        if (!target) return;
        boxes.forEach(({ at: [x, y, z], size: [w, h, d] }, i) => writeInstance(target, i, x, y, z, 0, w, h, d));
        finishInstances(target, boxes.length);
        target.computeBoundingSphere();
    }, [mesh, boxes]);
}

/** The beacon's glow at `now` seconds: pulsing while the site runs, steady otherwise and under reduced motion. */
export function beaconGlow(now: number, pulse: boolean, reducedMotion: boolean): number {
    return pulse && !reducedMotion ? BEACON_GLOW * (0.35 + 0.65 * Math.abs(Math.sin(now * 3))) : BEACON_GLOW;
}

function Beacon({ colour, pulse, reducedMotion }: { colour: string; pulse: boolean; reducedMotion: boolean }) {
    const material = useWorldMaterial(colour, { emissive: colour, emissiveIntensity: BEACON_GLOW });
    // The stage draws on demand: the pulse asks for its own frames (the decorative idle loop), and rests steady when it stops.
    const pulsing = pulse && !reducedMotion;
    useIdleLoop(pulsing ? (now) => { material.emissiveIntensity = beaconGlow(now, true, false); } : null);
    useEffect(() => { if (!pulsing) material.emissiveIntensity = BEACON_GLOW; }, [pulsing, material]);
    const geometry = useShapeGeometry(['sphere', LOT_BEACON.radius, 16, 12]);
    return <mesh geometry={geometry} material={material} position={[...LOT_BEACON.at]} castShadow />;
}

export function WebsiteLot({ shape, look, colours, box, reducedMotion }: WebsiteLotProps) {
    const storeys = useMemo(() => shape.buildings.flatMap((building) => building.storeys), [shape]);
    const roofs = useMemo(() => shape.buildings.map((building) => building.roof), [shape]);
    const padMaterial = useWorldMaterial(colours.pad);
    const storeyMaterial: MeshStandardMaterial = useWorldMaterial(colours.body,
        { ...STOREY_SURFACE, emissive: colours.roof, emissiveIntensity: look.glow });
    const roofMaterial = useWorldMaterial(colours.roof);
    const storeyMesh = useRef<InstancedMesh>(null);
    const roofMesh = useRef<InstancedMesh>(null);
    useBoxes(storeyMesh, storeys);
    useBoxes(roofMesh, roofs);
    return <group position={[shape.x, 0, shape.z]} scale={shape.scale}>
        <mesh geometry={box} material={padMaterial} position={[...shape.pad.at]} scale={[...shape.pad.size]} receiveShadow />
        <instancedMesh ref={storeyMesh} args={[box, undefined, LOT.maxFolders * LOT.maxStoreys]} material={storeyMaterial} {...SHADOWED} />
        <instancedMesh ref={roofMesh} args={[box, undefined, LOT.maxFolders]} material={roofMaterial} {...SHADOWED} />
        {look.beacon !== 'off' && <Beacon colour={colours.beacon} pulse={look.beacon === 'pulse'} reducedMotion={reducedMotion} />}
    </group>;
}
