/**
 * The website lots (M:2767-2779): each site the user makes stands on its own lot, a pad with one low building per folder and
 * a storey per file, roofed in the site's own colour (`siteColour`: the design's warm orange, its teal). While the site runs
 * its storeys glow in that colour and a beacon burns on the pad's corner; while it starts the beacon pulses. The storeys and
 * roofs of a lot are two instanced meshes over one shared unit box, so a lot costs the same few draw calls whatever its size.
 * The material is a prop, not a constructor argument, so a recolour (theme, Running) keeps the instances' transforms.
 * The lot's name, run state and Expand are WP-F's sign (`../signs/LotSign`), anchored by this layout's `lotAnchors`.
 */

import { useEffect, useLayoutEffect, useMemo, useRef, type RefObject } from 'react';
import { BoxGeometry, Matrix4, Quaternion, Vector3, type InstancedMesh, type MeshStandardMaterial } from 'three';
import type { ThemeColors, WorldColors } from '../../../scene/themeTokens';
import type { AgentWorldRow } from '../../../viewSpec/agentWorldTypes';
import { SHADOWED, useWorldMaterial } from '../worldMaterial';
import { useIdleLoop } from '../landmarks/idleLoop';
import { placeActions, type LotFolder, type PlaceRun, type WorkspaceSiteValue } from '../hq/siteContext';
import { placeHandle } from '../hq/hqLayout';
import { LOT, LOT_BEACON, lotLook, lotRoofColour, lotShape, type LotBox } from './lotLayout';

const STOREY_SURFACE = { roughness: 0.6 } as const;
export const BEACON_GLOW = 1.2;

export interface WebsiteLotsProps {
    rows: readonly AgentWorldRow[];
    colors: ThemeColors;
    world: WorldColors | null;
    folders: Readonly<Record<string, readonly LotFolder[]>> | undefined;
    run: Readonly<Record<string, PlaceRun>> | undefined;
    reducedMotion: boolean;
    /** The site's place-action port: the object's Run / Publish chips run through it (`placeActions`). */
    placeAction?: WorkspaceSiteValue['placeAction'];
}

const ROTATION = new Quaternion();

/** Writes each box's transform (a unit box scaled to its size) into the instanced mesh. */
function useBoxes(mesh: RefObject<InstancedMesh | null>, boxes: readonly LotBox[]): void {
    useLayoutEffect(() => {
        const target = mesh.current;
        if (!target) return;
        const matrix = new Matrix4();
        boxes.forEach((box, i) => target.setMatrixAt(i, matrix.compose(new Vector3(...box.at), ROTATION, new Vector3(...box.size))));
        target.count = boxes.length;
        target.instanceMatrix.needsUpdate = true;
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
    return <mesh material={material} position={[...LOT_BEACON.at]} castShadow>
        <sphereGeometry args={[LOT_BEACON.radius, 16, 12]} />
    </mesh>;
}

function WebsiteLot({ row, index, box, props }: { row: AgentWorldRow; index: number; box: BoxGeometry; props: WebsiteLotsProps }) {
    const { colors, world } = props;
    const shape = useMemo(() => lotShape(index, props.folders?.[row.id]), [index, props.folders, row.id]);
    const storeys = useMemo(() => shape.buildings.flatMap((building) => building.storeys), [shape]);
    const roofs = useMemo(() => shape.buildings.map((building) => building.roof), [shape]);
    const look = lotLook(props.run?.[row.id]);
    const roof = world ? lotRoofColour(index, world) : colors.worldAccent;
    const padMaterial = useWorldMaterial(colors.district);
    const storeyMaterial: MeshStandardMaterial = useWorldMaterial(world?.buildingBody ?? colors.envelope,
        { ...STOREY_SURFACE, emissive: roof, emissiveIntensity: look.glow });
    const roofMaterial = useWorldMaterial(roof);
    const storeyMesh = useRef<InstancedMesh>(null);
    const roofMesh = useRef<InstancedMesh>(null);
    useBoxes(storeyMesh, storeys);
    useBoxes(roofMesh, roofs);
    return <group position={[shape.x, 0, shape.z]} name={`lot:${row.id}`} userData={placeHandle(row, look.running, { actions: placeActions(props, row.id) })}>
        <mesh material={padMaterial} position={[...shape.pad.at]} receiveShadow>
            <boxGeometry args={[...shape.pad.size]} />
        </mesh>
        <instancedMesh ref={storeyMesh} args={[box, undefined, LOT.maxFolders * LOT.maxStoreys]} material={storeyMaterial} {...SHADOWED} />
        <instancedMesh ref={roofMesh} args={[box, undefined, LOT.maxFolders]} material={roofMaterial} {...SHADOWED} />
        {look.beacon !== 'off' && <Beacon colour={colors.diffAdded} pulse={look.beacon === 'pulse'} reducedMotion={props.reducedMotion} />}
    </group>;
}

export function WebsiteLots(props: WebsiteLotsProps) {
    const box = useMemo(() => new BoxGeometry(1, 1, 1), []);
    useEffect(() => () => box.dispose(), [box]);
    return <>{props.rows.map((row, index) => <WebsiteLot key={row.id} row={row} index={index} box={box} props={props} />)}</>;
}
