/**
 * How much of the stage's left the World's side panel covers (px in the overlay's box), for what must stay beside it. It is the
 * width the panel really has, whatever its stylesheet made it, read when the panel or the stage changes size, never per frame.
 */

import { useLayoutEffect, useRef, type RefObject } from 'react';
import type { StageBus } from '../anchor/stageBus';
import { sizeWatch } from '../sizeWatch';
import { BAR_SPARE_PX } from './handleLayout';

/** The shortest bar: its name cut to the least `.aw-actbar__name` allows. */
const LEAST_BAR_PX = 60;

/** Null: the panel leaves no room for a bar beside it. Also written on `el` as `--aw-covered`, for its stylesheet. */
export function useDrawerCover(bus: StageBus, el: RefObject<HTMLElement | null>): RefObject<number | null> {
    const covered = useRef<number | null>(0);
    useLayoutEffect(() => {
        const box = el.current, stage = box?.closest<HTMLElement>('.aw-stage'), overlay = box?.closest<HTMLElement>('.aw-interaction');
        if (!box || !stage || !overlay) return undefined;
        let drawer: HTMLElement | null = null;
        const measure = () => {
            // The panel's own width, not where its slide has got to.
            const width = stage.clientWidth, edge = Math.min(drawer?.offsetWidth ?? 0, width);
            const inset = overlay.getBoundingClientRect().left - stage.getBoundingClientRect().left;
            const over = Math.max(0, Math.round(edge - inset));
            covered.current = over > 0 && width - edge < BAR_SPARE_PX + LEAST_BAR_PX ? null : over;
            box.style.setProperty('--aw-covered', `${covered.current ?? 0}px`);
            bus.invalidate();
        };
        const sizes = sizeWatch(measure);
        const find = () => {
            const now = stage.querySelector<HTMLElement>('.aw-drawer');
            if (now === drawer) return;
            drawer = now;
            sizes.watch(now ? [now, stage] : []);
            measure();
        };
        find();
        // The panel can come, go or be replaced while the bar stands.
        const children = new MutationObserver(find);
        children.observe(stage, { childList: true });
        return () => { children.disconnect(); sizes.stop(); };
    }, [bus, el]);
    return covered;
}
