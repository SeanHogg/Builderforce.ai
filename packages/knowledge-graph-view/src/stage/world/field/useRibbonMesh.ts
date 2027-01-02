/** One flat mesh of ground ribbons: redrawn when its inputs change, and again on every step of a gesture when it follows one. */

import { useEffect, useLayoutEffect, useMemo, useRef } from 'react';
import { useThree } from '@react-three/fiber';
import { BufferGeometry, DoubleSide, Mesh, MeshBasicMaterial } from 'three';
import type { FieldPreview } from './fieldPreview';
import { layRibbons, Ribbons } from './ribbons';

/** `follow`: redraw as the gesture's preview changes. */
export function useRibbonMesh(draw: (ribbons: Ribbons) => void, deps: readonly unknown[], order: number, follow?: Pick<FieldPreview, 'subscribe'>): Mesh {
    const mesh = useMemo(() => {
        const made = new Mesh(new BufferGeometry(), new MeshBasicMaterial({ vertexColors: true, transparent: true, side: DoubleSide, depthWrite: false, toneMapped: false }));
        made.renderOrder = order;
        return made;
    }, [order]);
    useEffect(() => () => { mesh.geometry.dispose(); (mesh.material as MeshBasicMaterial).dispose(); }, [mesh]);
    const invalidate = useThree((s) => s.invalidate);
    const latest = useRef(draw);
    latest.current = draw;
    useLayoutEffect(() => {
        const redraw = () => {
            const ribbons = new Ribbons();
            latest.current(ribbons);
            layRibbons(ribbons, mesh.geometry);
            mesh.visible = ribbons.index.length > 0;
            invalidate();
        };
        redraw();
        return follow?.subscribe(redraw);
        // `draw` is a fresh closure each render; `deps` say when what it draws changed.
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [mesh, follow, invalidate, ...deps]);
    return mesh;
}
