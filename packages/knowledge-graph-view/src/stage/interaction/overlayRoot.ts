/**
 * The interaction layer's DOM: one absolutely placed box over the canvas (inside the stage's box, so its pointer events
 * reach nothing below it) with its own React root, the way drei's `Html` does it. The layer lives in the R3F tree, which
 * cannot render DOM; everything the DOM part needs is passed as props (contexts do not cross roots).
 *
 * A press on a badge, chip or grip must not also reach the stage's click-to-select (`StageInteraction`) or the rig's
 * drag: the box stops `pointerdown` from bubbling on to the stage.
 */

import { useEffect, useLayoutEffect, useState, type ReactNode } from 'react';
import { createRoot, type Root } from 'react-dom/client';

export function useOverlayRoot(host: HTMLElement | null, content: ReactNode): HTMLDivElement | null {
    const [mount, setMount] = useState<{ el: HTMLDivElement; root: Root } | null>(null);
    useEffect(() => {
        if (!host) return undefined;
        const el = document.createElement('div');
        el.className = 'aw-interaction';
        el.dataset.stageInteractionGrammar = '';
        const stop = (e: Event) => { if (e.target !== el) e.stopPropagation(); };
        el.addEventListener('pointerdown', stop);
        el.addEventListener('dblclick', stop);
        host.appendChild(el);
        const root = createRoot(el);
        setMount({ el, root });
        return () => {
            setMount(null);
            el.removeEventListener('pointerdown', stop);
            el.removeEventListener('dblclick', stop);
            // Unmounting a root during another root's commit warns; let the commit finish first.
            queueMicrotask(() => { root.unmount(); el.remove(); });
        };
    }, [host]);
    useLayoutEffect(() => { mount?.root.render(content); });
    return mount?.el ?? null;
}
