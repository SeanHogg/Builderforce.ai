import { useLayoutEffect, useRef } from 'react';
import { slotHalfPx, type Projector } from '@builderforce/stage3d/kit';
import { useStageBus } from './stageBus';
import { slotTopY } from './useSlotAnchor';

const scratch = new Float64Array(2);

/** Pin a handle beside a visible mark. Findings sit above; journey stops sit below. */
export function useMarkBadge<T extends HTMLElement>(key: string, above?: number) {
    const bus = useStageBus();
    const ref = useRef<T>(null);
    useLayoutEffect(() => {
        let last = '';
        const write = (projector: Projector | null) => {
            const el = ref.current;
            if (!el) return;
            const p = bus.placement, slot = bus.displaySlotOf(key);
            const shown = !!projector && !!p && !bus.tweening && slot >= 0 && p.scale[slot]! > 0;
            if (!shown || !projector || !p) { el.style.visibility = 'hidden'; return; }
            const x = p.position[slot * 3]!, y = slotTopY(bus, p, slot), z = p.position[slot * 3 + 2]!;
            if (!projector.project(x, y, z, scratch)) { el.style.visibility = 'hidden'; return; }
            const r = slotHalfPx(p, slot, projector.pxPerWorld);
            const transform = `translate3d(${Math.round(scratch[0]! + r + 2)}px, ${Math.round(scratch[1]! + (above === undefined ? r + 2 : -r - above))}px, 0)`;
            el.style.visibility = '';
            if (transform === last) return;
            last = transform;
            el.style.transform = transform;
        };
        write(bus.projector);
        const offFrame = bus.onFrame(write);
        const offSettle = bus.onSettle(() => write(bus.projector));
        const offTween = bus.onTween(() => write(bus.projector));
        return () => { offFrame(); offSettle(); offTween(); };
    }, [bus, key, above]);
    return ref;
}
