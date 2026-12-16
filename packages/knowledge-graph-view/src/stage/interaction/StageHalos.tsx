/**
 * Stage halos (mockup M:3168-3176, M:3185): a pulsing ring round each highlighted place — one its layer flags
 * (`HandleTag.highlight`) — and round every agent waiting on a person (an `ask`), in the warning tone.
 */

import { useEffect, useMemo } from 'react';
import { useFrame } from '@react-three/fiber';
import { Group, type MeshBasicMaterial } from 'three';
import { paintCss, ring } from '../overlay/OverlayLayer';
import type { Target } from './affordances';
import { placeRing, usePulse } from './SelectionRing';

/** The targets that carry a halo, and in which tone. */
export function haloTargets(targets: readonly Target[]): { target: Target; tone: 'accent' | 'warn' }[] {
    const out: { target: Target; tone: 'accent' | 'warn' }[] = [];
    for (const t of targets) {
        if (t.kind === 'ask') out.push({ target: t, tone: 'warn' });
        else if (t.tag?.highlight) out.push({ target: t, tone: 'accent' });
    }
    return out;
}

/** A halo is a little wider than its object, with a broad band. */
const HALO_GROW = 1.25, HALO_INNER = 0.85, HALO_MAX = 32;

/** `targets` is read every frame (a waiting agent walks). */
export function StageHalos({ targets, accent, warn, reducedMotion }: { targets: () => readonly Target[]; accent: string; warn: string; reducedMotion: boolean }) {
    // A fixed pool (no mesh per frame): the first HALO_MAX halos show.
    const pool = useMemo(() => Array.from({ length: HALO_MAX }, () => ring(996, 0.6, HALO_INNER)), []);
    const group = useMemo(() => { const g = new Group(); g.name = 'interaction:halos'; g.add(...pool); return g; }, [pool]);
    useEffect(() => () => { for (const m of pool) { m.geometry.dispose(); (m.material as MeshBasicMaterial).dispose(); } }, [pool]);
    useFrame(() => {
        const halos = haloTargets(targets());
        pool.forEach((mesh, i) => {
            const halo = halos[i];
            placeRing(mesh, halo?.target ?? null, HALO_GROW);
            if (halo) paintCss(mesh.material as MeshBasicMaterial, halo.tone === 'warn' ? warn : accent);
        });
    });
    usePulse(pool, reducedMotion, 0.5);
    return <primitive object={group} />;
}
