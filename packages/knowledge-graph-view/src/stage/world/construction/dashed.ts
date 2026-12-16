/**
 * The construction scenery's lines (the design's `dashed` / `dashedRect` / `makeScaffold`, M:2677-2689): pure segment
 * builders, and ONE `LineSegments` per set (every plot outline in one draw, every scaffold in another), rebuilt when its
 * points change and disposed with the layer. Points are xyz pairs in mockup units; colours are token colours.
 */

import { useEffect, useLayoutEffect, useMemo } from 'react';
import { BufferAttribute, BufferGeometry, LineBasicMaterial, LineDashedMaterial, LineSegments } from 'three';
import { useThree } from '@react-three/fiber';

type Pts = number[];

/** A w × d rectangle's four edges on the ground at height `y`, centred on (`cx`, `cz`). */
export function rectSegments(cx: number, cz: number, w: number, d: number, y: number, out: Pts = []): Pts {
    const c = [[-w / 2, -d / 2], [w / 2, -d / 2], [w / 2, d / 2], [-w / 2, d / 2]] as const;
    c.forEach((p, i) => { const q = c[(i + 1) % 4]!; out.push(cx + p[0], y, cz + p[1], cx + q[0], y, cz + q[1]); });
    return out;
}

/** A box's twelve edges (the design's `EdgesGeometry(BoxGeometry)`), from `y0` up `h`. */
export function boxEdgeSegments(cx: number, cz: number, w: number, d: number, y0: number, h: number, out: Pts = []): Pts {
    rectSegments(cx, cz, w, d, y0, out);
    rectSegments(cx, cz, w, d, y0 + h, out);
    for (const [sx, sz] of [[-1, -1], [1, -1], [1, 1], [-1, 1]] as const) {
        out.push(cx + sx * w / 2, y0, cz + sz * d / 2, cx + sx * w / 2, y0 + h, cz + sz * d / 2);
    }
    return out;
}

/** The design's scaffold (M:2680-2686): four posts, a ring per lift and a cross brace on two faces, `levels` lifts up `h`. */
export function scaffoldSegments(cx: number, cz: number, r: number, y0: number, h: number, levels = 4, out: Pts = []): Pts {
    const cs = [[-1, -1], [1, -1], [1, 1], [-1, 1]] as const;
    for (const [sx, sz] of cs) out.push(cx + sx * r, y0, cz + sz * r, cx + sx * r, y0 + h, cz + sz * r);
    for (let i = 0; i <= levels; i++) {
        const y = y0 + h * i / levels;
        cs.forEach((a, k) => { const b = cs[(k + 1) % 4]!; out.push(cx + a[0] * r, y, cz + a[1] * r, cx + b[0] * r, y, cz + b[1] * r); });
    }
    for (let i = 0; i < levels; i++) {
        const lo = y0 + h * i / levels, hi = y0 + h * (i + 1) / levels;
        out.push(cx - r, lo, cz - r, cx + r, hi, cz - r, cx - r, lo, cz + r, cx + r, hi, cz + r);
    }
    return out;
}

/**
 * ONE line set: dashed (`dash` > 0, the design's dash and 0.7 gap) or solid. Null when there are no points. The geometry
 * and material are disposed when the set is rebuilt or the layer unmounts.
 */
export function useLineSet(points: readonly number[], color: string, dash = 0, name = 'construction-lines'): LineSegments | null {
    const invalidate = useThree((state) => state.invalidate);
    const lines = useMemo(() => {
        if (!points.length) return null;
        const geometry = new BufferGeometry();
        geometry.setAttribute('position', new BufferAttribute(new Float32Array(points), 3));
        const material = dash > 0
            ? new LineDashedMaterial({ color, dashSize: dash, gapSize: dash * 0.7, transparent: true })
            : new LineBasicMaterial({ color, transparent: true });
        const set = new LineSegments(geometry, material);
        if (dash > 0) set.computeLineDistances();
        set.name = name;
        set.frustumCulled = false;
        return set;
    }, [points, dash, name]); // eslint-disable-line react-hooks/exhaustive-deps
    useLayoutEffect(() => {
        if (!lines) return;
        (lines.material as LineBasicMaterial).color.set(color);
        invalidate();
    }, [lines, color, invalidate]);
    useEffect(() => () => { if (!lines) return; lines.geometry.dispose(); (lines.material as LineBasicMaterial).dispose(); }, [lines]);
    return lines;
}
