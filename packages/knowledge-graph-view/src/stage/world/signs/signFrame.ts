/**
 * The signs layer's per-frame DOM discipline (WP-F): ONE read pass, then ONE write pass, so a frame never forces a layout
 * per sign. Sizes are read from a cache and measured only when a sign is new, its content changed (a commit, a resize the
 * size watcher reports), or a write this layer made could have resized it (a size flag flipped, the sign shown again);
 * a frame with unchanged signs reads no layout at all. The writes are collected while placing and applied after.
 */

export interface SignSize { width: number; height: number }
export type ReadSize = (el: HTMLElement) => SignSize;

/** The one layout read: the sign's box. */
export const readSize: ReadSize = (el) => ({ width: el.offsetWidth, height: el.offsetHeight });

const isEmpty = (size: SignSize) => size.width === 0 && size.height === 0;

/** Each sign's measured size, kept until something can have changed it. */
export class SignSizes {
    private readonly sizes = new Map<HTMLElement, SignSize>();
    /** The signs whose size may have changed since it was measured. */
    private readonly stale = new Set<HTMLElement>();

    constructor(private readonly read: ReadSize = readSize) {}

    /**
     * The sign's size: cached, else measured now (a read pass only — never after this frame's writes). A hidden sign measures
     * 0 × 0, which would fit anywhere: it keeps the last size it had on show, so a plate hidden at the edge stays hidden
     * instead of flashing. Showing it again re-measures it (`applySignWrites`).
     */
    get(el: HTMLElement): SignSize {
        const last = this.sizes.get(el);
        if (last && !this.stale.has(el)) return last;
        this.stale.delete(el);
        const now = this.read(el);
        const size = last && el.hidden && isEmpty(now) ? last : now;
        this.sizes.set(el, size);
        return size;
    }

    invalidate(el: Element): void { if (this.sizes.has(el as HTMLElement)) this.stale.add(el as HTMLElement); }

    /** The signs re-rendered as `live`: each is measured afresh, and the ones that are gone are let go. */
    refresh(live: Iterable<HTMLElement>): void {
        const kept = new Set(live);
        for (const el of this.sizes.keys()) {
            if (kept.has(el)) this.stale.add(el);
            else { this.sizes.delete(el); this.stale.delete(el); }
        }
    }
}

/** What a frame does to one sign: show or hide it, place it (its bottom-centre, px), and set a size-changing flag. */
export interface SignWrite {
    el: HTMLElement;
    hidden: boolean;
    at?: { x: number; y: number } | null;
    /** A `data-*` flag that changes the sign's content (`far` drops a line, `near` adds one). */
    flag?: { name: string; on: boolean };
}

/**
 * The write pass: applies every write, and marks stale the cached size of a sign a write could have resized (a flipped flag,
 * a sign shown again after being hidden), so the next frame's read pass measures it. Writes only what changed. True when a
 * size went stale: the stage draws on demand, so the caller asks for that next frame.
 */
export function applySignWrites(writes: readonly SignWrite[], sizes: SignSizes): boolean {
    let remeasure = false;
    for (const { el, hidden, at, flag } of writes) {
        let resized = false;
        if (flag && (flag.name in el.dataset) !== flag.on) {
            if (flag.on) el.dataset[flag.name] = ''; else delete el.dataset[flag.name];
            resized = true;
        }
        if (el.hidden !== hidden) {
            if (!hidden) resized = true;
            el.hidden = hidden;
        }
        if (!hidden && at) {
            const left = Math.round(at.x) + 'px', top = Math.round(at.y) + 'px';
            if (el.style.left !== left) el.style.left = left;
            if (el.style.top !== top) el.style.top = top;
        }
        if (resized) { sizes.invalidate(el); remeasure = true; }
    }
    return remeasure;
}

/** The signs' DOM by role and key, found once per commit (not queried every frame). */
export interface SignElements {
    plates: Map<string | undefined, HTMLElement>;
    signs: Map<string | undefined, HTMLElement>;
    badges: Map<string | undefined, HTMLElement>;
    storeys: Map<string | undefined, HTMLElement>;
}

const byData = (root: HTMLElement, key: 'lotSign' | 'badge' | 'storey' | 'place', attr: string) =>
    new Map(Array.from(root.querySelectorAll<HTMLElement>(`[${attr}]`), el => [el.dataset[key], el]));

export function signElements(root: HTMLElement): SignElements {
    return {
        plates: byData(root, 'place', 'data-place'),
        signs: byData(root, 'lotSign', 'data-lot-sign'),
        badges: byData(root, 'badge', 'data-badge'),
        storeys: byData(root, 'storey', 'data-storey'),
    };
}
