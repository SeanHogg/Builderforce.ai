/** What is carried over the ground goes a step with each arrow key, and a longer one with Shift. */

import { defaultIsTypingTarget as typing } from '@builderforce/stage3d/kit';

const ARROWS: Readonly<Record<string, readonly [dx: number, dz: number]>> = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] };
const BIG_STEP = 4;

/** `step` in design units; false when nothing is carried now, and the key is the page's. Returns the stop. */
export function arrowSteps(step: (dx: number, dz: number) => boolean): () => void {
    const key = (e: KeyboardEvent) => {
        const arrow = ARROWS[e.key], far = e.shiftKey ? BIG_STEP : 1;
        if (!arrow || e.defaultPrevented || typing(e.target) || !step(arrow[0] * far, arrow[1] * far)) return;
        e.preventDefault();
        e.stopPropagation();
    };
    window.addEventListener('keydown', key, true);
    return () => window.removeEventListener('keydown', key, true);
}
