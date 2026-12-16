/**
 * The hover rim (mockup M:2977-2978, M:3091-3095): the box outline of what the pointer or the keyboard is on — a building,
 * a landmark, a lot, an agent — in the focus colour, drawn over everything (no depth test). It follows a walking agent.
 */

import { useEffect, useMemo } from 'react';
import { useFrame } from '@react-three/fiber';
import { Box3, Box3Helper, Color, type LineBasicMaterial } from 'three';
import { paintCss } from '../overlay/OverlayLayer';
import type { Target } from './affordances';

/** Which target the rim outlines: a badge under the pointer, then the focused badge, then the stage's hovered mark. */
export function rimTarget(targets: readonly Target[], over: string | null, focus: string | null, markHover: string | null): Target | null {
    const key = over ?? focus ?? markHover;
    return key ? targets.find((t) => t.key === key) ?? null : null;
}

/** Fits the rim's box to a target (hidden for null). */
export function fitRim(rim: Box3Helper, t: Target | null): void {
    rim.visible = !!t;
    if (!t) return;
    rim.box.min.set(t.min[0], t.min[1], t.min[2]);
    rim.box.max.set(t.max[0], t.max[1], t.max[2]);
}

export function HoverRim({ target, color }: { target: () => Target | null; color: string }) {
    const rim = useMemo(() => {
        const helper = new Box3Helper(new Box3(), new Color());
        const m = helper.material as LineBasicMaterial;
        m.depthTest = false;
        m.transparent = true;
        helper.renderOrder = 999;
        helper.name = 'interaction:rim';
        helper.visible = false;
        return helper;
    }, []);
    useEffect(() => () => { rim.geometry.dispose(); (rim.material as LineBasicMaterial).dispose(); }, [rim]);
    paintCss(rim.material as LineBasicMaterial, color);
    useFrame(() => fitRim(rim, target()));
    return <primitive object={rim} />;
}
