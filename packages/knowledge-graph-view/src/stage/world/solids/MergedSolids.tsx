/**
 * Solids that are mostly each their own shape (a town and its buildings, a landmark), as at most TWO draws: what takes the light and
 * what gives it off (`Solid.unlit`). The geometry is made once per list (`mergeSolids.ts`), a theme change only repaints it, and it
 * is freed with the component. Parts that move are not solids: they stay meshes of their own.
 */

import { useEffect, useLayoutEffect, useMemo } from 'react';
import { useThree } from '@react-three/fiber';
import { useUnlitMaterial, useWorldMaterial } from '../worldMaterial';
import type { SolidsProps } from './InstancedSolids';
import { mergeSolids, paintMerged } from './mergeSolids';

const VERTEX_COLOURS = { vertexColors: true } as const;

function useMerged<Tone extends string>({ solids, tones }: Pick<SolidsProps<Tone>, 'solids' | 'tones'>) {
    const invalidate = useThree((state) => state.invalidate);
    const merged = useMemo(() => mergeSolids(solids), [solids]);
    useEffect(() => () => merged.geometry.dispose(), [merged]);
    useLayoutEffect(() => {
        paintMerged(merged, tones);
        invalidate();
    }, [merged, tones, invalidate]);
    return merged.geometry;
}

function Lit<Tone extends string>({ name, shadow = 'receive', ...rest }: SolidsProps<Tone>) {
    const material = useWorldMaterial(undefined, VERTEX_COLOURS);
    return <mesh name={name} geometry={useMerged(rest)} material={material} castShadow={shadow === 'both'} receiveShadow={shadow !== 'none'} />;
}

function Glowing<Tone extends string>({ name, ...rest }: SolidsProps<Tone>) {
    const material = useUnlitMaterial(VERTEX_COLOURS);
    return <mesh name={`${name}-lights`} geometry={useMerged(rest)} material={material} />;
}

export function MergedSolids<Tone extends string>({ solids, ...rest }: SolidsProps<Tone>) {
    const [lit, glowing] = useMemo(() => [solids.filter(({ unlit }) => !unlit), solids.filter(({ unlit }) => unlit)], [solids]);
    return <>
        {lit!.length ? <Lit solids={lit!} {...rest} /> : null}
        {glowing!.length ? <Glowing solids={glowing!} {...rest} /> : null}
    </>;
}
