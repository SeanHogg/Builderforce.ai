/**
 * The picked object's pulsing ground ring (mockup M:2976, M:3068-3077) for landmarks, lots, kiosks, cards and pieces, from
 * the overlay's ground-ring builder (`OverlayLayer.ring`). Under reduced motion the ring holds still.
 */

import { useEffect, useMemo } from 'react';
import { useFrame } from '@react-three/fiber';
import type { Mesh, MeshBasicMaterial } from 'three';
import { useIdleFrames } from '../framePace';
import { paintCss, ring } from '../overlay/OverlayLayer';
import type { Target } from './affordances';
import { centreOf } from './targets';

/** Rings float this far over the ground (world units). */
export const RING_LIFT = 0.36;
const RING_INNER = 0.9;

/** A ring's opacity at time `t` (s): a slow pulse, or still under reduced motion. */
export function pulseOpacity(t: number, reducedMotion: boolean, base = 0.75, swing = 0.2): number {
    return reducedMotion ? base + swing / 2 : base + swing * Math.sin(t * 3);
}

/** Pulses these rings at the decorative pace while any is shown (the on-demand frame loop keeps drawing only then). */
export function usePulse(meshes: readonly Mesh[], reducedMotion: boolean, base?: number): void {
    const askNext = useIdleFrames();
    useFrame(({ clock }) => {
        const opacity = pulseOpacity(clock.elapsedTime, reducedMotion, base);
        let shown = false;
        for (const m of meshes) {
            if (!m.visible) continue;
            (m.material as MeshBasicMaterial).opacity = opacity;
            shown = true;
        }
        if (shown && !reducedMotion) askNext();
    });
}

/** Places a ground ring round a target (hidden for null). */
export function placeRing(mesh: Mesh, t: Target | null, grow = 1): void {
    mesh.visible = !!t;
    if (!t) return;
    const [x, z] = centreOf(t);
    mesh.position.set(x, t.min[1] + RING_LIFT, z);
    mesh.scale.setScalar(Math.max(0.5, t.radius * grow));
}

/**
 * The ring is drawn for a picked landmark, lot, kiosk, card or piece. A mark has the overlay's torus, and a picked agent
 * the figures' own ground ring (`AgentFigures`, sized up through `WorldLayerProps.selected`).
 */
export function ringTarget(t: Target | null): Target | null {
    return t && t.source !== 'mark' && t.source !== 'agent' ? t : null;
}

export function useRingMesh(order: number, opacity: number): Mesh {
    const mesh = useMemo(() => ring(order, opacity, RING_INNER), [order, opacity]);
    useEffect(() => () => { mesh.geometry.dispose(); (mesh.material as MeshBasicMaterial).dispose(); }, [mesh]);
    return mesh;
}

/** `target` is read every frame (a picked agent walks). */
export function SelectionRing({ target, color, reducedMotion }: { target: () => Target | null; color: string; reducedMotion: boolean }) {
    const mesh = useRingMesh(997, 0.85);
    mesh.name = 'interaction:selection';
    paintCss(mesh.material as MeshBasicMaterial, color);
    useFrame(() => placeRing(mesh, ringTarget(target())));
    usePulse([mesh], reducedMotion);
    return <primitive object={mesh} />;
}
