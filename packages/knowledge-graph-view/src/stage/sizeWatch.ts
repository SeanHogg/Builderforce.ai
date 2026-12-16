/**
 * The stage overlays' ONE size watcher: a ResizeObserver over a set of DOM elements (the HUD chrome the plates avoid, the
 * in-world signs), reporting the elements that changed size so their cached measurement is dropped. The first report of
 * each newly watched element is the observe itself, not a change, so it is skipped. No ResizeObserver: a watcher that
 * never reports (the caches then refresh on their other triggers).
 */

/** A size watcher over a set of elements: `watch` replaces the set; `stop` ends it. */
export interface SizeWatch {
    watch(elements: Iterable<Element>): void;
    stop(): void;
}

export function sizeWatch(changed: (elements: readonly Element[]) => void): SizeWatch {
    if (typeof ResizeObserver === 'undefined') return { watch: () => {}, stop: () => {} };
    const fresh = new Set<Element>();
    const observer = new ResizeObserver((entries) => {
        const moved: Element[] = [];
        for (const entry of entries) if (!fresh.delete(entry.target)) moved.push(entry.target);
        if (moved.length) changed(moved);
    });
    return {
        watch(elements) {
            observer.disconnect();
            fresh.clear();
            for (const el of elements) { fresh.add(el); observer.observe(el); }
        },
        stop: () => observer.disconnect(),
    };
}
