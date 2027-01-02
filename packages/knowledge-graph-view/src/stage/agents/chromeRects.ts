/**
 * The stage's own chrome the agents' plates and bubbles pack around (mockup OCCUPIED, M:1753): the HUD, the zoom rail,
 * the signs. Measuring it is a layout read per element, so it is measured only when it can have moved — the camera's
 * projection changed (its `key`: a move, a zoom, a resize), the plates re-rendered, a chrome element changed size — and
 * reused on every other frame (a still camera with agents walking).
 */

import type { ScreenBox } from '@builderforce/agent-world/stage';
import { sizeWatch, type SizeWatch } from '../sizeWatch';

export type { SizeWatch };

/** The chrome the plates avoid. `.aw-place-plate` is a town's sign and a place's. */
export const CHROME = '.hud, .aw-zoomrail, .aw-sign, .aw-lot-sign, .aw-place-plate, .aw-session-plate, .aw-topbar > *';

/** Each visible chrome element's box, relative to `container`, and the elements to watch: those, and the top bar, which a panel beside it moves with all it holds. */
export function measureChrome(container: HTMLElement, selector = CHROME): { boxes: ScreenBox[]; elements: HTMLElement[] } {
    const root = container.closest('.aw-stage') ?? container.parentElement;
    if (!root) return { boxes: [], elements: [] };
    const at = container.getBoundingClientRect(), boxes: ScreenBox[] = [], elements: HTMLElement[] = [];
    for (const el of root.querySelectorAll<HTMLElement>(selector)) {
        if (container.contains(el) || el.closest('[hidden]')) continue;
        elements.push(el);
        const r = el.getBoundingClientRect();
        if (r.width >= 1 && r.height >= 1) boxes.push({ x0: r.left - at.left, x1: r.right - at.left, y0: r.top - at.top, y1: r.bottom - at.top });
    }
    const bar = root.querySelector<HTMLElement>('.aw-topbar');
    if (bar) elements.push(bar);
    return { boxes, elements };
}

const sameElements = (a: readonly HTMLElement[], b: readonly HTMLElement[]) => a.length === b.length && a.every((el, i) => el === b[i]);

/**
 * The chrome's boxes, measured for a new projection and once more on its next frame, then reused until something can have
 * moved them. The second read is the signs': they are placed for a projection on the same frame the plates measure it, after
 * them, so the first read can see the signs where the last projection put them.
 */
export class ChromeRectCache {
    private key: string | null = null;
    /** The current key was measured on a frame after its first: its boxes include the signs placed for it. */
    private confirmed = false;
    private boxes: readonly ScreenBox[] = [];
    private watched: readonly HTMLElement[] = [];
    private readonly sizes: SizeWatch;

    constructor(private readonly measure = measureChrome, watch: (changed: () => void) => SizeWatch = sizeWatch) {
        this.sizes = watch(() => this.invalidate());
    }

    /** The boxes for the frame whose projection is `frameKey`; measured only when the cache is stale. */
    get(container: HTMLElement, frameKey: string): readonly ScreenBox[] {
        if (frameKey === this.key && this.confirmed) return this.boxes;
        this.confirmed = frameKey === this.key;
        const { boxes, elements } = this.measure(container);
        // Re-watched only when the chrome itself changed, not on every frame of a camera move.
        if (!sameElements(elements, this.watched)) { this.watched = elements; this.sizes.watch(elements); }
        this.key = frameKey;
        this.boxes = boxes;
        return boxes;
    }

    /** Something moved the chrome: the next frame measures it again. */
    invalidate(): void { this.key = null; }

    dispose(): void { this.sizes.stop(); this.watched = []; this.key = null; }
}
