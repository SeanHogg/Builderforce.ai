/**
 * What the header puts away on a phone or a narrow panel (design: `@media (max-width:690px)`): where you are, saved and the people
 * move, as the same elements, into the menu the project's name opens. They live in ONE box that is always drawn into, so nothing of
 * the host's starts over when that menu opens or closes.
 */
import { createContext, useCallback, useContext, useEffect, useLayoutEffect, useRef, useState, type RefObject } from 'react';

/** The widest header that folds (the design's phone rule; `worldHeader.css` measures the same width). */
const FOLD_MAX = 690;

/** The box the folded parts stand in; null while they stand in the row. */
export const HeaderFoldContext = createContext<HTMLElement | null>(null);

/** Inside the header's project part: whether there is anything folded for its menu to hold. */
export const useHeaderFolded = (): boolean => useContext(HeaderFoldContext) !== null;

/** Whether the header is this narrow, and the box its parts then go into. */
export function useHeaderFold(row: RefObject<HTMLElement | null>): HTMLElement | null {
    const [box] = useState(() => (typeof document === 'undefined' ? null : document.createElement('div')));
    const [narrow, setNarrow] = useState(false);
    useLayoutEffect(() => {
        const header = row.current;
        if (!header) return undefined;
        // A header that is not laid out has no width of its own: the window's answers.
        const measure = () => {
            const { width } = header.getBoundingClientRect();
            setNarrow(width > 0 ? width <= FOLD_MAX : window.matchMedia?.(`(max-width:${FOLD_MAX}px)`).matches ?? false);
        };
        measure();
        if (typeof ResizeObserver === 'undefined') return undefined;
        const observer = new ResizeObserver(measure);
        observer.observe(header);
        return () => observer.disconnect();
    }, [row]);
    return narrow ? box : null;
}

/** A press that goes somewhere else, so the menu it is in closes: a place, Share's sheet, or Build on the ground under it. */
const LEAVES = '[data-header-part="location"] button, [data-header-part="share"] button, [data-header-part="build"] button:not([aria-disabled="true"])';

/** In a project menu: the header's folded parts. Draws nothing while the header is wide enough to hold them. */
export function HeaderFold({ onLeave }: { onLeave: () => void }) {
    const box = useContext(HeaderFoldContext);
    const leave = useRef(onLeave);
    leave.current = onLeave;
    const stand = useCallback((node: HTMLDivElement | null) => { if (node && box) node.append(box); }, [box]);
    // The parts are portalled from other trees, whose presses React does not hand to this menu: read them off the DOM.
    useEffect(() => {
        if (!box) return undefined;
        const press = (event: MouseEvent) => { if (event.target instanceof Element && event.target.closest(LEAVES)) leave.current(); };
        box.addEventListener('click', press);
        return () => box.removeEventListener('click', press);
    }, [box]);
    return box ? <div ref={stand} className="aw-header-fold" data-testid="agent-world-header-fold" /> : null;
}
