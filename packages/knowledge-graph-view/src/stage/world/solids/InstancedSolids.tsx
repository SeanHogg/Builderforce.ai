/**
 * Many solids that repeat a few shapes (the island's trees, lamps and planks), as ONE instanced mesh per shape: what a `Solid` is,
 * is `solidModel.ts`. Solids that are mostly each their own shape (a town's buildings) go through `MergedSolids` instead. The
 * geometry, the material and the instances are freed on unmount.
 */

import { useLayoutEffect, useMemo } from 'react';
import { Color, type InstancedMesh } from 'three';
import { useThree } from '@react-three/fiber';
import { useInstances, type PartShadow } from '../landmarks/parts';
import { useUnlitMaterial, useWorldMaterial } from '../worldMaterial';
import { useShapeGeometry } from '../worldShapes';
import { finishInstances } from '../instanceMatrix';
import { groupSolids, solidColour, solidMatrix, type Solid, type SolidGroup } from './solidModel';

export type { Solid, SolidShape } from './solidModel';

const paint = new Color();

/** Writes every solid's place, size and colour into its copy. */
export function writeSolids<Tone extends string>(mesh: InstancedMesh, solids: readonly Solid<Tone>[], tones: Readonly<Record<Tone, string>>): void {
    solids.forEach((solid, i) => {
        mesh.setMatrixAt(i, solidMatrix(solid));
        mesh.setColorAt(i, solidColour(solid, tones, paint));
    });
    finishInstances(mesh, solids.length);
    if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
    mesh.computeBoundingSphere();
}

export interface SolidsProps<Tone extends string> {
    /** Keep the list between renders: a new one is laid out again. */
    solids: readonly Solid<Tone>[];
    tones: Readonly<Record<Tone, string>>;
    name: string;
    shadow?: PartShadow;
}

interface OneShapeProps<Tone extends string> extends Omit<SolidsProps<Tone>, 'solids'> { group: SolidGroup<Tone> }

function OneShape<Tone extends string>({ group: { key, shape, unlit, solids }, tones, name, shadow = 'receive' }: OneShapeProps<Tone>) {
    const invalidate = useThree((state) => state.invalidate);
    const lit = useWorldMaterial(), glowing = useUnlitMaterial();
    const mesh = useInstances(useShapeGeometry(shape), unlit ? glowing : lit, solids.length);
    useLayoutEffect(() => {
        mesh.name = `${name}-${key}`;
        writeSolids(mesh, solids, tones);
        invalidate();
    }, [mesh, name, key, solids, tones, invalidate]);
    return <primitive object={mesh} castShadow={!unlit && shadow === 'both'} receiveShadow={!unlit && shadow !== 'none'} dispose={null} />;
}

export function InstancedSolids<Tone extends string>({ solids, ...rest }: SolidsProps<Tone>) {
    const groups = useMemo(() => groupSolids(solids), [solids]);
    return <>{groups.map((group) => <OneShape key={group.key} group={group} {...rest} />)}</>;
}
