/**
 * What covers the stage where a selected object's controls (its grips, its action bar) could stand: the top bar's own pieces (one
 * row on a desktop, up to three on a phone) and the host's bars over the foot of the stage, whose height the host gives as
 * `--aw-foot` (interaction.css pads the overlay roots by it). Measured when something can have moved one of them (`coverWatch`) and
 * after a commit, never for a camera move. The same array back means that none of them moved.
 */

import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import type { ScreenBox } from '@builderforce/agent-world/stage';
import type { Projector } from '@builderforce/stage3d/kit';
import { ChromeRectCache, measureChrome } from '../agents/chromeRects';
import type { StageBus } from '../anchor/stageBus';
import { sizeWatch, type SizeWatch } from '../sizeWatch';

export type StageCover = readonly ScreenBox[];

const NOTHING: StageCover = [];

const sameBoxes = (a: StageCover, b: StageCover) => a === b || (a.length === b.length
    && a.every((p, i) => p.x0 === b[i]!.x0 && p.x1 === b[i]!.x1 && p.y0 === b[i]!.y0 && p.y1 === b[i]!.y1));

function measureCover(root: HTMLElement) {
    const { boxes } = measureChrome(root, '.aw-topbar > *');
    const foot = parseFloat(getComputedStyle(root).paddingBottom) || 0, { width, height } = root.getBoundingClientRect();
    if (foot > 0) boxes.push({ x0: 0, x1: width, y0: height - foot, y1: height });
    const stage = root.closest<HTMLElement>('.aw-stage'), bar = stage?.querySelector<HTMLElement>('.aw-topbar');
    return { boxes, elements: [root, ...(stage ? [stage] : []), ...(bar ? [bar, ...bar.querySelectorAll<HTMLElement>(':scope > *')] : [])] };
}

/**
 * Watches for all that can move a piece of the top bar: a piece or the bar changes size, or one comes, goes, is shown, is filled or is
 * marked otherwise. The size watcher alone is not enough: a piece that has no size when it is first watched gives no first report,
 * so its becoming visible is taken for one.
 */
function coverWatch(changed: () => void): SizeWatch {
    const sizes = sizeWatch(changed), marks = typeof MutationObserver === 'undefined' ? null : new MutationObserver(changed);
    return {
        watch(elements) {
            const all = [...elements];
            sizes.watch(all);
            marks?.disconnect();
            for (const el of all) marks?.observe(el, { attributes: true, childList: true });
        },
        stop() { sizes.stop(); marks?.disconnect(); },
    };
}

/** `root`: the overlay root the controls stand in, as large as the stage. The boxes are px in it. */
export function useStageCover(bus: StageBus, root: () => HTMLElement | null): (projector: Projector) => StageCover {
    const [cover] = useState(() => new ChromeRectCache(measureCover, (changed) => coverWatch(() => { changed(); bus.invalidate(); })));
    useLayoutEffect(() => cover.invalidate());
    useEffect(() => () => cover.dispose(), [cover]);
    const last = useRef(NOTHING);
    return ({ width, height }) => {
        const at = root(), now = at ? cover.get(at, `${width}x${height}`) : NOTHING;
        if (!sameBoxes(now, last.current)) last.current = now;
        return last.current;
    };
}
